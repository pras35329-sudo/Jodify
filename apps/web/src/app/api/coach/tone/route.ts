import { NextResponse } from "next/server";

import { mlFetch } from "@/lib/ml";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** Soft start-up coach: detect Gottman's Four Horsemen + suggest a gentler version. */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { text } = await req.json().catch(() => ({}));
  const t = typeof text === "string" ? text.trim().slice(0, 2000) : "";
  if (!t) return NextResponse.json({ error: "Write a message first." }, { status: 400 });

  try {
    const r = await mlFetch("/coach/tone", {
      method: "POST",
      body: JSON.stringify({ text: t, rewrite: true }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return NextResponse.json({ error: "Coach unavailable" }, { status: 502 });
    await supabase.rpc("log_feature", { p_feature: "tone_coach" });
    return NextResponse.json(await r.json());
  } catch {
    return NextResponse.json({ error: "The coach isn't reachable right now." }, { status: 502 });
  }
}
