import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";

const VALID = new Set(["dowry", "scam", "toxicity"]);
const MAX_LEN = 2000;

/**
 * Send a chat message *through moderation* (F3/F13).
 *
 * This route is the ONLY writer of messages (migration 0014 removed the client
 * insert policy), so the dowry / scam / toxicity classifier can't be bypassed.
 * Membership is checked with the user's own session (RLS); the insert uses the
 * service role, and DB triggers still enforce: participant-only, conversation
 * open, not blocked, and the 5-open-chats limit (F9).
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

  const { conversation_id, body: raw } = await req.json().catch(() => ({}));
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!conversation_id || !body) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }
  if (body.length > MAX_LEN) {
    return NextResponse.json(
      { error: `Messages can be at most ${MAX_LEN} characters.` },
      { status: 400 },
    );
  }

  // RLS returns the conversation only if the caller is a participant.
  const { data: convo } = await supabase
    .from("conversations")
    .select("id, status, match:matches(user_a, user_b)")
    .eq("id", conversation_id)
    .maybeSingle();
  if (!convo) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  if (convo.status !== "active") {
    return NextResponse.json({ error: "This conversation has been closed." }, { status: 409 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  // Moderate (best-effort — if ML is down we still send, unflagged).
  // Every message is checked by rules -> LLM judge -> trained classifiers in the
  // ML service. The LLM step has its own 6 s timeout per provider (and falls back
  // to the classifiers), so allow up to 15 s here before giving up.
  let moderation: any = { flagged: false, label: null, labels: {} };
  try {
    const r = await mlFetch(`/moderate/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: body }),
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) moderation = await r.json();
  } catch {
    /* ML offline → send unflagged */
  }
  const label = moderation.flagged && VALID.has(moderation.label) ? moderation.label : null;

  const { data: message, error } = await admin
    .from("messages")
    .insert({
      conversation_id,
      sender_id: user.id,
      body,
      flagged: !!label,
      flagged_label: label,
    })
    .select("id, sender_id, body, created_at, flagged, flagged_label")
    .single();

  if (error) {
    // Trigger messages (closed / blocked / 5-open-chats limit) are user-facing.
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await admin.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversation_id);

  if (label) {
    await admin.from("moderation_queue").insert({
      target_type: "message",
      target_id: message.id,
      user_id: user.id,
      label,
      score: moderation.labels?.[label] ?? null,
      payload: moderation.detail ?? {},
    });
  }

  // Demo profiles (synthetic seed users) answer via the ML service. Fire and
  // forget — the reply arrives over Realtime like any other message.
  const match: any = Array.isArray(convo.match) ? convo.match[0] : convo.match;
  const otherId = match?.user_a === user.id ? match?.user_b : match?.user_a;
  if (otherId) {
    mlFetch(`/demo/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversation_id, demo_user_id: otherId }),
    }).catch(() => undefined);
  }

  await supabase.rpc("touch_activity");
  return NextResponse.json({ message, moderation: { flagged: !!label, label } });
}
