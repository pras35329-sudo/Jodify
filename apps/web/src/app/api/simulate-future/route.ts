import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/**
 * Future Together Simulator (F1). Only available to the two people in a mutual
 * match: we verify the requester is a participant (their session + RLS), then
 * use the service role to read BOTH users' private blueprint/financial/conflict
 * answers (owner-only RLS) and ask the ML service to simulate.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { conversation_id } = await req.json().catch(() => ({}));
  if (!conversation_id) {
    return NextResponse.json({ error: "Missing conversation_id" }, { status: 400 });
  }

  // RLS returns the conversation only if the requester is a participant.
  const { data: convo } = await supabase
    .from("conversations")
    .select("id, match:matches(user_a, user_b)")
    .eq("id", conversation_id)
    .maybeSingle();
  if (!convo) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const match: any = Array.isArray(convo.match) ? convo.match[0] : convo.match;
  const otherId = match.user_a === user.id ? match.user_b : match.user_a;
  const ids = [user.id, otherId];

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Simulator needs the service role key" }, { status: 503 });
  }

  const [{ data: blueprints }, { data: qa }, { data: profiles }] = await Promise.all([
    admin.from("blueprint").select("*").in("user_id", ids),
    admin
      .from("questionnaire_answers")
      .select("user_id, section, answers")
      .in("user_id", ids)
      .in("section", ["financial", "conflict"]),
    admin.from("profiles").select("id, display_name").in("id", ids),
  ]);

  const build = (uid: string) => {
    const bp: any = (blueprints ?? []).find((r: any) => r.user_id === uid) ?? {};
    const fin = (qa ?? []).find((r: any) => r.user_id === uid && r.section === "financial");
    const con = (qa ?? []).find((r: any) => r.user_id === uid && r.section === "conflict");
    const name = (profiles ?? []).find((r: any) => r.id === uid)?.display_name ?? null;
    return {
      name,
      blueprint: {
        career_after_marriage: bp.career_after_marriage,
        living_arrangement: bp.living_arrangement,
        chores_split: bp.chores_split,
        finances: bp.finances,
        relocation: bp.relocation,
        surname_change: bp.surname_change,
        caring_for_parents: bp.caring_for_parents,
      },
      financial: fin?.answers ?? {},
      conflict: con?.answers ?? {},
    };
  };

  try {
    const res = await mlFetch(`/simulate-future`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: build(user.id), b: build(otherId), use_llm: true }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`ml_${res.status}`);
    await supabase.rpc("log_feature", { p_feature: "future_simulator" });
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ error: "Simulator unavailable" }, { status: 502 });
  }
}
