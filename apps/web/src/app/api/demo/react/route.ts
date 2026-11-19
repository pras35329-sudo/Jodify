import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/**
 * A demo (synthetic) profile decides whether to like the user back.
 *
 * The decision is made in the ML service from the reciprocal model's
 * P(demo likes user) — so demo behaviour reflects the same compatibility logic
 * as real ranking, and the whole product can be exercised by one tester.
 * Only works for profiles flagged is_demo, and only after the user really
 * liked them.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ matched: false });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { target_id } = await req.json().catch(() => ({}));
  if (!target_id) return NextResponse.json({ error: "Missing target_id" }, { status: 400 });

  const [{ data: liked }, { data: card }] = await Promise.all([
    supabase
      .from("interactions")
      .select("type")
      .eq("actor_id", user.id)
      .eq("target_id", target_id)
      .maybeSingle(),
    supabase.from("profile_cards").select("is_demo").eq("id", target_id).maybeSingle(),
  ]);
  if (liked?.type !== "like" || !card?.is_demo) return NextResponse.json({ matched: false });

  try {
    const r = await mlFetch(`/demo/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id, demo_user_id: target_id }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return NextResponse.json({ matched: false });
    return NextResponse.json(await r.json());
  } catch {
    return NextResponse.json({ matched: false });
  }
}
