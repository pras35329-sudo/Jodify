import { NextResponse } from "next/server";

import { mlFetch } from "@/lib/ml";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Research results for the Lab dashboard.
 *  ?source=real (default) — ONLY real survey responses (is_synthetic = false)
 *  ?source=synthetic      — the seeded demo data, to show the pipeline works
 * Real and synthetic data are never mixed.
 */
export async function GET(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  const synthetic = new URL(req.url).searchParams.get("source") === "synthetic";
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await admin
      .from("survey_responses")
      .select("consent, answers, age_group, gender, city_tier, outcome, meta")
      .eq("is_synthetic", synthetic)
      .range(from, from + 999);
    all.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  // Seeded rows predate the intention item; give them one so the pipeline runs.
  const responses = synthetic
    ? all.map((r, i) => ({
        ...r,
        outcome: {
          intent_3y: Math.max(1, Math.min(5, Math.round(5 - (Number(r.answers?.fin1 ?? 3) + Number(r.answers?.fam1 ?? 3)) / 2 + ((i % 3) - 1)))),
        },
        meta: { attention_ok: true, duration_ms: 120000 },
      }))
    : all;

  const { data: checkinsData } = await admin
    .from("readiness_checkins")
    .select("user_id, readiness, created_at")
    .order("created_at");
  const checkins = { data: checkinsData };
  const byUser = new Map<string, number[]>();
  for (const c of checkins.data ?? []) {
    if (c.readiness == null) continue;
    byUser.set(c.user_id, [...(byUser.get(c.user_id) ?? []), Number(c.readiness)]);
  }
  const pairs = Array.from(byUser.values()).filter((v) => v.length >= 2).map((v) => [v[0], v[v.length - 1]]);

  const post = (path: string, body: unknown) =>
    mlFetch(path, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  const get = (path: string) => mlFetch(path).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  const [survey, readiness, validation, safety] = await Promise.all([
    post("/research/study", { responses }),
    post("/readiness/change", { pairs }),
    get("/readiness/validation"),
    get("/safety/eval"),
  ]);

  return NextResponse.json({
    source: synthetic ? "synthetic" : "real",
    survey,
    readiness: { ...readiness, users_with_two_checkins: pairs.length },
    validation,
    safety,
  });
}
