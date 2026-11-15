import { notFound, redirect } from "next/navigation";

import { ChatRoom } from "@/components/chat/chat-room";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Stage } from "@/lib/chat";

export const metadata = { title: "Chat — Jodify" };

export default async function ChatPage({ params }: { params: { id: string } }) {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // RLS returns the conversation only if the user is a participant.
  const { data: convo } = await supabase
    .from("conversations")
    .select("id, stage, status, match:matches(user_a, user_b)")
    .eq("id", params.id)
    .maybeSingle();

  if (!convo) notFound();

  const match: any = Array.isArray(convo.match) ? convo.match[0] : convo.match;
  const otherId = match.user_a === user.id ? match.user_b : match.user_a;

  const [{ data: me }, { data: other }, { data: msgs }] = await Promise.all([
    supabase.from("profiles").select("interests").eq("id", user.id).single(),
    supabase
      .from("profiles")
      .select("id, display_name, interests")
      .eq("id", otherId)
      .single(),
    supabase
      .from("messages")
      .select("id, sender_id, body, created_at, flagged, flagged_label")
      .eq("conversation_id", params.id)
      .order("created_at")
      .limit(300),
  ]);

  // Primary photo (signed URL) for the other person.
  let photoUrl: string | null = null;
  const { data: photo } = await supabase
    .from("photos")
    .select("storage_path, is_primary")
    .eq("user_id", otherId)
    .order("is_primary", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (photo) {
    const { data } = await supabase.storage
      .from("photos")
      .createSignedUrl(photo.storage_path, 3600);
    photoUrl = data?.signedUrl ?? null;
  }

  const myInterests: string[] = me?.interests ?? [];
  const otherInterests: string[] = other?.interests ?? [];
  const shared = myInterests.filter((i) => otherInterests.includes(i));

  return (
    <main className="h-dvh bg-background">
      <ChatRoom
        conversationId={convo.id}
        meId={user.id}
        other={{
          id: otherId,
          display_name: other?.display_name ?? null,
          photo_url: photoUrl,
        }}
        initialStage={(convo.stage as Stage) ?? "light"}
        initialStatus={convo.status}
        sharedInterests={shared}
        initialMessages={msgs ?? []}
      />
    </main>
  );
}
