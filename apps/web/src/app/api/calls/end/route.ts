import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";

const REASONS = new Set(["completed", "left", "cancelled", "timeout"]);

/** End / hang up a call (Phase 18). Either participant may end it. */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { call_id, reason } = await req.json().catch(() => ({}));
  if (!call_id) return NextResponse.json({ error: "Missing call_id" }, { status: 400 });

  const { data: call } = await supabase
    .from("calls")
    .select("id, caller_id, callee_id, status")
    .eq("id", call_id)
    .maybeSingle();
  if (!call) return NextResponse.json({ error: "Call not found" }, { status: 404 });
  if (call.caller_id !== user.id && call.callee_id !== user.id) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  // Already finished by the guard or the other side — nothing to do.
  if (["ended", "declined", "cancelled"].includes(call.status)) {
    return NextResponse.json({ ok: true, status: call.status });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  const end_reason = REASONS.has(reason) ? reason : "completed";
  await admin
    .from("calls")
    .update({ status: "ended", end_reason, ended_at: new Date().toISOString() })
    .eq("id", call_id);

  // Tell the guard to leave the room (best-effort).
  try {
    await mlFetch("/guard/stop", { method: "POST", body: JSON.stringify({ call_id }) });
  } catch {
    /* ignore */
  }

  return NextResponse.json({ ok: true, status: "ended" });
}
