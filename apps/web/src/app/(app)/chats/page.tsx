import Link from "next/link";
import { redirect } from "next/navigation";
import { HeartHandshake } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCards, getPhotos } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { STAGE_LABELS, type Stage } from "@/lib/chat";
import { cn, timeAgo } from "@/lib/utils";

export const metadata = { title: "Chats — Jodify" };
export const dynamic = "force-dynamic";

const OPEN_CHAT_LIMIT = 5;

export default async function ChatsPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: convos } = await supabase
    .from("conversations")
    .select("id, stage, status, updated_at, match:matches(user_a, user_b)")
    .order("updated_at", { ascending: false });

  const rows = (convos ?? []).map((c: any) => {
    const match = Array.isArray(c.match) ? c.match[0] : c.match;
    const otherId = match.user_a === user.id ? match.user_b : match.user_a;
    return { id: c.id, stage: c.stage as Stage, status: c.status as string, otherId };
  });
  const convoIds = rows.map((r) => r.id);

  const [people, photos, { data: msgs }, { data: reads }] = await Promise.all([
    getCards(supabase, rows.map((r) => r.otherId)),
    getPhotos(supabase, rows.map((r) => r.otherId)),
    convoIds.length
      ? supabase
          .from("messages")
          .select("conversation_id, sender_id, body, created_at")
          .in("conversation_id", convoIds)
          .order("created_at", { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] as any[] }),
    convoIds.length
      ? supabase.from("conversation_reads").select("conversation_id, last_read_at").in("conversation_id", convoIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const last = new Map<string, { body: string; at: string; mine: boolean }>();
  const lastFromThem = new Map<string, string>();
  for (const m of msgs ?? []) {
    if (!last.has(m.conversation_id)) {
      last.set(m.conversation_id, { body: m.body, at: m.created_at, mine: m.sender_id === user.id });
    }
    if (m.sender_id !== user.id && !lastFromThem.has(m.conversation_id)) {
      lastFromThem.set(m.conversation_id, m.created_at);
    }
  }
  const readAt = new Map((reads ?? []).map((r: any) => [r.conversation_id, r.last_read_at]));
  const isUnread = (id: string) => {
    const theirs = lastFromThem.get(id);
    if (!theirs) return false;
    const read = readAt.get(id);
    return !read || new Date(theirs) > new Date(read);
  };

  // Active chats first (most recent activity), closed ones at the bottom.
  const sorted = [...rows].sort((a, b) => {
    if ((a.status === "closed") !== (b.status === "closed")) return a.status === "closed" ? 1 : -1;
    return (last.get(b.id)?.at ?? "").localeCompare(last.get(a.id)?.at ?? "");
  });
  const activeCount = rows.filter((r) => r.status === "active").length;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <PageHeader
        title="Chats"
        subtitle={
          rows.length
            ? `${activeCount} of ${OPEN_CHAT_LIMIT} open conversations — intentional by design.`
            : undefined
        }
      />

      {activeCount >= OPEN_CHAT_LIMIT && (
        <div className="mb-4 rounded-xl border bg-card p-3 text-sm text-muted-foreground">
          You&apos;re at {OPEN_CHAT_LIMIT} open conversations. Close one kindly (&ldquo;End
          politely&rdquo; inside a chat) to start another.
        </div>
      )}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
          <HeartHandshake className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">No conversations yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            When you and someone like each other, a chat opens here.
          </p>
          <Button asChild>
            <Link href="/matches">See today&apos;s matches</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {sorted.map((r) => {
            const p = people.get(r.otherId);
            const ph = photos.get(r.otherId);
            const l = last.get(r.id);
            const unread = isUnread(r.id);
            const closed = r.status === "closed";
            return (
              <li key={r.id}>
                <Link
                  href={`/chats/${r.id}`}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/40",
                    closed && "opacity-60",
                  )}
                >
                  <Avatar name={p?.display_name} url={ph?.urls[0]} blurred={ph?.blurred} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={cn("truncate", unread ? "font-semibold" : "font-medium")}>
                        {p?.display_name ?? "Your match"}
                      </p>
                      {p?.is_demo && <Badge variant="outline">Demo</Badge>}
                      <Badge variant={closed ? "outline" : "secondary"} className="ml-auto shrink-0">
                        {closed ? "Closed" : STAGE_LABELS[r.stage]}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <p
                        className={cn(
                          "truncate text-sm",
                          unread ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {l ? `${l.mine ? "You: " : ""}${l.body}` : closed ? "Conversation closed" : "You matched — say hello 👋"}
                      </p>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {timeAgo(l?.at)}
                      </span>
                      {unread && (
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
