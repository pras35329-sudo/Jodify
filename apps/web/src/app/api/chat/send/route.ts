import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";
const VALID = new Set(["dowry", "scam", "toxicity"]);

/**
 * Send a chat message *through moderation* (F3/F13): the ML service classifies
 * the text; if flagged, the message is stored with a flag and enqueued for
 * admin review. The message still sends — the recipient gets a warning card.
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

  const { conversation_id, body } = await req.json().catch(() => ({}));
  if (!conversation_id || !body?.trim()) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  // Moderate (best-effort — if ML is down we still send, unflagged).
  let moderation: any = { flagged: false, label: null, labels: {} };
  try {
    const r = await fetch(`${ML_URL}/moderate/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: body }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) moderation = await r.json();
  } catch {
    /* ML offline → send unflagged */
  }

  const label = moderation.flagged && VALID.has(moderation.label) ? moderation.label : null;

  // Insert via the user's session (RLS enforces sender + conversation + the
  // 5-open-chats trigger).
  const { data: message, error } = await supabase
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
    // e.g. the F9 conversation-limit trigger.
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Enqueue for admin review (admin-only table → service role).
  if (label) {
    const admin = createAdminClient();
    if (admin) {
      await admin.from("moderation_queue").insert({
        target_type: "message",
        target_id: message.id,
        user_id: user.id,
        label,
        score: moderation.labels?.[label] ?? null,
        payload: moderation.detail ?? {},
      });
    }
  }

  return NextResponse.json({ message, moderation: { flagged: !!label, label } });
}
