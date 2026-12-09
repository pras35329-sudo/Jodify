import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Start a video-call request from a chat (Phase 18, F13/F15).
 *
 * Guard rails (enforced by can_call() in the DB): mutual match, open chat at
 * the 'values'/'future' stage, BOTH users Aadhaar-verified (Phase 17), neither
 * sanctioned, not a blocked pair. Creating the request also records the
 * caller's consent to the AI safety guard — the callee consents on accept.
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

  // RLS: the conversation (and its match) is only returned to a participant.
  const { data: convo } = await supabase
    .from("conversations")
    .select("id, status, match:matches(id, user_a, user_b)")
    .eq("id", conversation_id)
    .maybeSingle();
  if (!convo?.match) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const match = Array.isArray(convo.match) ? convo.match[0] : convo.match;
  const callee = match.user_a === user.id ? match.user_b : match.user_a;

  // can_call() re-checks verification / sanctions / stage on both sides.
  const { data: allowed, error: rpcErr } = await supabase.rpc("can_call", {
    p_match: match.id,
    p_user: user.id,
  });
  if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  if (!allowed) {
    return NextResponse.json(
      {
        error:
          "Video calls need both of you to be verified, not blocked, and the chat to have reached the Values stage.",
      },
      { status: 403 },
    );
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  // One active request/session per match at a time.
  await admin
    .from("calls")
    .update({ status: "cancelled", end_reason: "cancelled" })
    .eq("match_id", match.id)
    .in("status", ["requested", "accepted"]);

  const room_name = `call_${crypto.randomUUID()}`;
  const { data: call, error } = await admin
    .from("calls")
    .insert({
      match_id: match.id,
      caller_id: user.id,
      callee_id: callee,
      room_name,
      status: "requested",
    })
    .select("id, room_name")
    .single();
  if (error || !call) {
    return NextResponse.json({ error: error?.message ?? "Could not start call" }, { status: 500 });
  }

  // Caller consents to the safety guard by starting the call.
  await admin.from("call_consents").insert({ call_id: call.id, user_id: user.id });

  return NextResponse.json({ call_id: call.id, room_name: call.room_name });
}
