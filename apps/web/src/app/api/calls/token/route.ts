import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isLiveKitConfigured, mintCallToken, LIVEKIT_URL } from "@/lib/livekit";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";

/**
 * Mint a LiveKit join token for a participant of an accepted call (Phase 18).
 *
 * On the first token after both sides consented, the call goes 'live' and the
 * ML safety guard is asked to join the room (best-effort — if it can't, the
 * call still connects, but is unmonitored; the UI should warn).
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!isLiveKitConfigured()) {
    return NextResponse.json({ error: "Video calling isn't configured on this server." }, { status: 503 });
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { call_id } = await req.json().catch(() => ({}));
  if (!call_id) return NextResponse.json({ error: "Missing call_id" }, { status: 400 });

  const { data: call } = await supabase
    .from("calls")
    .select("id, match_id, caller_id, callee_id, room_name, status")
    .eq("id", call_id)
    .maybeSingle();
  if (!call) return NextResponse.json({ error: "Call not found" }, { status: 404 });
  if (call.caller_id !== user.id && call.callee_id !== user.id) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  if (!["accepted", "live"].includes(call.status)) {
    return NextResponse.json({ error: "This call isn't active." }, { status: 409 });
  }

  // Re-check eligibility right before connecting (a fresh sanction must block it).
  const { data: allowed } = await supabase.rpc("can_call", {
    p_match: call.match_id,
    p_user: user.id,
  });
  if (!allowed) {
    return NextResponse.json({ error: "You can no longer join this call." }, { status: 403 });
  }

  // First connection must bring the AI safety guard up BEFORE anyone joins —
  // an unmonitored call is not allowed, so a guard failure blocks the call.
  if (call.status === "accepted") {
    let guardOk = false;
    try {
      const res = await mlFetch("/guard/start", {
        method: "POST",
        body: JSON.stringify({
          call_id: call.id,
          room_name: call.room_name,
          user_a: call.caller_id,
          user_b: call.callee_id,
        }),
      });
      guardOk = res.ok;
    } catch {
      guardOk = false;
    }
    if (!guardOk) {
      const admin = createAdminClient();
      if (admin) {
        await admin
          .from("calls")
          .update({ status: "ended", end_reason: "timeout", ended_at: new Date().toISOString() })
          .eq("id", call.id);
      }
      return NextResponse.json(
        { error: "The safety monitor is unavailable right now, so this call can't start. Please try again later." },
        { status: 503 },
      );
    }

    const admin = createAdminClient();
    if (admin) {
      await admin
        .from("calls")
        .update({ status: "live", started_at: new Date().toISOString() })
        .eq("id", call.id)
        .eq("status", "accepted"); // only the first one wins
    }
  }

  const token = await mintCallToken(call.room_name, user.id, "participant");
  return NextResponse.json({ token, url: LIVEKIT_URL, room_name: call.room_name });
}
