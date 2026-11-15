import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

/** Auth-gated proxy for guided conversation prompts (F11). */
export async function POST(req: Request) {
  if (isSupabaseConfigured) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  try {
    const res = await fetch(`${ML_URL}/conversation/prompts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`ml_${res.status}`);
    return NextResponse.json(await res.json());
  } catch {
    // Local fallback so suggestions work even if ML is offline.
    return NextResponse.json({ prompts: localPrompts(body), source: "fallback" });
  }
}

function localPrompts(b: any): string[] {
  const shared: string[] = Array.isArray(b.shared_interests) ? b.shared_interests : [];
  const out: string[] = [];
  if (shared[0]) out.push(`You both mentioned ${shared[0]} — how did you get into it?`);
  const byStage: Record<string, string[]> = {
    light: [
      "What's something small that made you smile this week?",
      "What's a place in your city you'd take someone on a first outing?",
    ],
    values: [
      "What's a value you hope a partner shares with you?",
      "For what in your life do you feel most grateful?",
    ],
    future: [
      "Where do you picture yourself living a few years from now?",
      "What does a good, ordinary weekend together look like to you?",
    ],
  };
  return out.concat(byStage[b.stage] ?? byStage.light).slice(0, 5);
}
