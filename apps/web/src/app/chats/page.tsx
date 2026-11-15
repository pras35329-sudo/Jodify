import Link from "next/link";
import { redirect } from "next/navigation";
import { HeartHandshake, MessageCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { STAGE_LABELS, type Stage } from "@/lib/chat";

export const metadata = { title: "Chats — Jodify" };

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

  const otherIds = rows.map((r) => r.otherId);
  const [{ data: profiles }, { data: lastMsgs }] = await Promise.all([
    otherIds.length
      ? supabase.from("profiles").select("id, display_name").in("id", otherIds)
      : Promise.resolve({ data: [] as any[] }),
    rows.length
      ? supabase
          .from("messages")
          .select("conversation_id, body, created_at")
          .in("conversation_id", rows.map((r) => r.id))
          .order("created_at", { ascending: false })
          .limit(400)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const nameById = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name]));
  const lastByConvo = new Map<string, string>();
  for (const m of lastMsgs ?? []) {
    if (!lastByConvo.has(m.conversation_id)) lastByConvo.set(m.conversation_id, m.body);
  }

  const activeCount = rows.filter((r) => r.status === "active").length;

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold">Chats</h1>
          <Button asChild variant="outline" size="sm">
            <Link href="/matches">Today&apos;s matches</Link>
          </Button>
        </div>

        {activeCount >= 5 && (
          <div className="mb-4 rounded-lg border bg-card p-3 text-sm text-muted-foreground">
            You have {activeCount} open conversations. Jodify caps active chats to
            keep things intentional — close one to free up space.
          </div>
        )}

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-10 text-center">
            <HeartHandshake className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">No conversations yet</p>
            <p className="text-sm text-muted-foreground">
              When you and someone like each other, a chat opens here.
            </p>
            <Button asChild>
              <Link href="/matches">See today&apos;s matches</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <Link key={r.id} href={`/chats/${r.id}`}>
                <Card className="transition-colors hover:bg-accent/40">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary">
                      <MessageCircle className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">
                          {nameById.get(r.otherId) ?? "Your match"}
                        </p>
                        <Badge variant={r.status === "closed" ? "outline" : "secondary"}>
                          {r.status === "closed" ? "Closed" : STAGE_LABELS[r.stage]}
                        </Badge>
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {lastByConvo.get(r.id) ?? "Say hello 👋"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
