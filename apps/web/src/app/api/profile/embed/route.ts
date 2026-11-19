import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/**
 * (Re)compute the caller's profile embedding (bio + interests + values).
 * Called when onboarding finishes and whenever the profile is saved, so
 * semantic matching never runs on a stale or missing vector.
 */
export async function POST() {
  if (!isSupabaseConfigured) return NextResponse.json({ ok: false });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const r = await mlFetch(`/embed/user`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id }),
      signal: AbortSignal.timeout(30000),
    });
    return NextResponse.json(await r.json(), { status: r.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, reason: "ml_unreachable" }, { status: 502 });
  }
}
