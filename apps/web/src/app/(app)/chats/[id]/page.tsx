import { notFound, redirect } from "next/navigation";

import { ChatRoom } from "@/components/chat/chat-room";
import { getCards, getPhotos } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import type { Stage } from "@/lib/chat";

export const metadata = { title: "Chat — Jodify" };
export const dynamic = "force-dynamic";

export default async function ChatPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // RLS returns the conversation only if the user is a participant.
  const { data: convo } = await supabase
    .from("conversations")
    .select("id, stage, status, closed_by, closed_reason, match:matches(user_a, user_b)")
    .eq("id", params.id)
    .maybeSingle();
  if (!convo) notFound();

  const match: any = Array.isArray(convo.match) ? convo.match[0] : convo.match;
  const otherId: string = match.user_a === user.id ? match.user_b : match.user_a;

  const [{ data: me }, people, photos, { data: msgs }, , { data: myBlock }] = await Promise.all([
    supabase.from("profiles").select("interests").eq("id", user.id).single(),
    getCards(supabase, [otherId]),
    getPhotos(supabase, [otherId]),
    supabase
      .from("messages")
      .select("id, sender_id, body, created_at, flagged, flagged_label")
      .eq("conversation_id", params.id)
      .order("created_at")
      .limit(500),
    supabase.rpc("mark_conversation_read", { p_conversation: params.id }),
    supabase
      .from("blocks")
      .select("blocked_id")
      .eq("blocker_id", user.id)
      .eq("blocked_id", otherId)
      .maybeSingle(),
  ]);

  const other = people.get(otherId);
  const myInterests: string[] = me?.interests ?? [];
  const shared = myInterests.filter((i) => (other?.interests ?? []).includes(i));

  return (
    <div className="h-dvh md:h-[calc(100dvh-3.5rem)]">
      <ChatRoom
        conversationId={convo.id}
        meId={user.id}
        other={{
          id: otherId,
          display_name: other?.display_name ?? null,
          photo_url: photos.get(otherId)?.urls[0] ?? null,
          photo_blurred: photos.get(otherId)?.blurred ?? false,
          is_demo: other?.is_demo ?? false,
          is_verified: other?.is_verified ?? false,
          last_active_at: other?.last_active_at ?? null,
        }}
        initialStage={(convo.stage as Stage) ?? "light"}
        initialStatus={convo.status}
        closedByMe={convo.closed_by === user.id}
        blockedByMe={!!myBlock}
        sharedInterests={shared}
        initialMessages={msgs ?? []}
      />
    </div>
  );
}
