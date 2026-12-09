import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Accept or decline an incoming video call (Phase 18).
 * Accepting records the callee's consent to the AI safety guard.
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

  const { call_id, action } = await req.json().catch(() => ({}));
  if (!call_id || (action !== "accept" && action !== "decline")) {
    return NextResponse.json({ error: "Missing call_id or action" }, { status: 400 });
  }

  // RLS: participants only.
  const { data: call } = await supabase
    .from("calls")
    .select("id, callee_id, status")
    .eq("id", call_id)
    .maybeSingle();
  if (!call) return NextResponse.json({ error: "Call not found" }, { status: 404 });
  if (call.callee_id !== user.id) {
    return NextResponse.json({ error: "Only the callee can respond" }, { status: 403 });
  }
  if (call.status !== "requested") {
    return NextResponse.json({ error: "This call is no longer pending." }, { status: 409 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  if (action === "decline") {
    await admin
      .from("calls")
      .update({ status: "declined", end_reason: "declined", ended_at: new Date().toISOString() })
      .eq("id", call_id);
    return NextResponse.json({ ok: true, status: "declined" });
  }

  // Accept: record consent + move to 'accepted' (tokens are minted next).
  await admin.from("call_consents").insert({ call_id, user_id: user.id });
  await admin.from("calls").update({ status: "accepted" }).eq("id", call_id);
  return NextResponse.json({ ok: true, status: "accepted" });
}
