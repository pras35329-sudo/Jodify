import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

/** Auth-gated proxy for the Talk-to-parents helper (F8). */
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
    const res = await fetch(`${ML_URL}/talk-to-parents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`ml_${res.status}`);
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json(
      { error: "The helper is unavailable. Start the ML service and try again." },
      { status: 502 },
    );
  }
}
