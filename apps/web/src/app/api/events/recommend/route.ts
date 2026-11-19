import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/** Event recommendations via interest clustering (F14). */
export async function GET() {
  if (!isSupabaseConfigured) return NextResponse.json({ recommendations: [] });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const res = await mlFetch(`/events/recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id, limit: 6 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error();
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ recommendations: [], ml_available: false });
  }
}
