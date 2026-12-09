import { NextResponse } from "next/server";

import { mlFetch } from "@/lib/ml";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const CHECKIN_EVERY_DAYS = 14;

async function usedFeatures(supabase: ReturnType<typeof createClient>, userId: string) {
  const { data } = await supabase.from("feature_events").select("feature").eq("user_id", userId);
  return Array.from(new Set((data ?? []).map((e: any) => e.feature)));
}

/** Readiness history + fresh recommendations (re-ranked by what you've tried). */
export async function GET() {
  if (!isSupabaseConfigured) return NextResponse.json({ history: [] });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: history }, used] = await Promise.all([
    supabase
      .from("readiness_checkins")
      .select("id, kind, answers, scores, readiness, created_at")
      .eq("user_id", user.id)
      .order("created_at"),
    usedFeatures(supabase, user.id),
  ]);
  const latest = history?.at(-1);
  let recommendations: any[] = [];
  if (latest) {
    try {
      const r = await mlFetch("/readiness/score", {
        method: "POST",
        body: JSON.stringify({ answers: latest.answers, used_features: used }),
      });
      if (r.ok) recommendations = (await r.json()).recommendations ?? [];
    } catch {
      /* ML offline — show history without suggestions */
    }
  }
  const next = latest
    ? new Date(new Date(latest.created_at).getTime() + CHECKIN_EVERY_DAYS * 864e5).toISOString()
    : null;
  return NextResponse.json({
    history: (history ?? []).map(({ answers: _a, ...rest }) => rest),
    used,
    recommendations,
    next_checkin_at: next,
  });
}

/** Submit a check-in; scores are computed server-side (never trusted from the client). */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { answers } = await req.json().catch(() => ({}));
  if (!answers || typeof answers !== "object") return NextResponse.json({ error: "Missing answers" }, { status: 400 });
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(answers)) {
    if (/^[a-z]+\d$/.test(k) && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5) clean[k] = v as number;
  }
  if (Object.keys(clean).length < 11) {
    return NextResponse.json({ error: "Please answer every statement." }, { status: 400 });
  }

  const used = await usedFeatures(supabase, user.id);
  const r = await mlFetch("/readiness/score", { method: "POST", body: JSON.stringify({ answers: clean, used_features: used }) });
  if (!r.ok) return NextResponse.json({ error: "Scoring service unavailable" }, { status: 502 });
  const scored = await r.json();

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });
  const { count } = await admin
    .from("readiness_checkins")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  const { error } = await admin.from("readiness_checkins").insert({
    user_id: user.id,
    kind: count ? "checkin" : "baseline",
    answers: clean,
    scores: { barriers: scored.barriers, priorities: scored.priorities, top_barriers: scored.top_barriers },
    readiness: scored.readiness,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await supabase.rpc("log_feature", { p_feature: "readiness_checkin" });
  return NextResponse.json(scored);
}
