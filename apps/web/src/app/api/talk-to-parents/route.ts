import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/** Auth-gated proxy for the Talk-to-parents helper (F8). */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  try {
    const res = await mlFetch(`/talk-to-parents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`ml_${res.status}`);
    await supabase.rpc("log_feature", { p_feature: "talk_to_parents" });
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json(
      { error: "The helper is unavailable. Start the ML service and try again." },
      { status: 502 },
    );
  }
}
