import Link from "next/link";
import { redirect } from "next/navigation";

import { EventsClient } from "@/components/events/events-client";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Community meetups — Jodify" };

export default async function EventsPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: events } = await supabase
    .from("events")
    .select("id, title, description, category, city, venue, starts_at, capacity, creator_id")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false });

  const ids = (events ?? []).map((e: any) => e.id);
  const [{ data: going }, { data: mine }] = await Promise.all([
    ids.length
      ? supabase.from("rsvps").select("event_id").eq("status", "going").in("event_id", ids)
      : Promise.resolve({ data: [] as any[] }),
    ids.length
      ? supabase.from("rsvps").select("event_id, status").eq("user_id", user.id).in("event_id", ids)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const goingCount = new Map<string, number>();
  for (const r of going ?? []) goingCount.set(r.event_id, (goingCount.get(r.event_id) ?? 0) + 1);
  const myStatus = new Map((mine ?? []).map((r: any) => [r.event_id, r.status]));

  const rows = (events ?? []).map((e: any) => ({
    ...e,
    going_count: goingCount.get(e.id) ?? 0,
    my_status: myStatus.get(e.id) ?? null,
  }));

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Community meetups</h1>
            <p className="text-sm text-muted-foreground">
              Real-life connection — small groups by city and shared interests.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/account">Back</Link>
          </Button>
        </div>
        <EventsClient meId={user.id} events={rows} />
      </div>
    </main>
  );
}
