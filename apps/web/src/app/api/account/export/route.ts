import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * "Download my data" (right to access — India DPDP Act 2023). Everything is
 * read with the user's own session, so RLS guarantees it's only their data.
 */
export async function GET() {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const own = (table: string, col = "user_id") => supabase.from(table).select("*").eq(col, user.id);
  const [profile, identity, preferences, blueprint, answers, photos, likes, matches, conversations, messages, reports, verifications, checkins, rsvps] =
    await Promise.all([
      own("profiles", "id"),
      own("identity"),
      own("preferences"),
      own("blueprint"),
      own("questionnaire_answers"),
      own("photos"),
      own("interactions", "actor_id"),
      supabase.from("matches").select("*"),
      supabase.from("conversations").select("*"),
      supabase.from("messages").select("*").order("created_at"),
      own("reports", "reporter_id"),
      own("verifications"),
      own("couple_checkins", "author_id"),
      own("rsvps"),
    ]);

  const body = {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at },
    profile: profile.data?.[0] ?? null,
    identity: identity.data?.[0] ?? null,
    preferences: preferences.data?.[0] ?? null,
    life_blueprint: blueprint.data?.[0] ?? null,
    questionnaire_answers: answers.data ?? [],
    photos: (photos.data ?? []).map((p: any) => ({ ...p, note: "Files are in your private storage folder." })),
    likes_and_passes_you_gave: likes.data ?? [],
    matches: matches.data ?? [],
    conversations: conversations.data ?? [],
    messages: messages.data ?? [],
    reports_you_filed: reports.data ?? [],
    verifications: verifications.data ?? [],
    couple_checkins: checkins.data ?? [],
    event_rsvps: rsvps.data ?? [],
  };

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="jodify-data-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
