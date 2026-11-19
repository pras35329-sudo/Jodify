import { redirect } from "next/navigation";

import { CoupleClient } from "@/components/couple/couple-client";
import { PageHeader } from "@/components/page-header";
import { getCards } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Couple Mode — Jodify" };

export default async function CouplePage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Mutual matches the user is part of (RLS returns only theirs).
  const { data: matches } = await supabase
    .from("matches")
    .select("id, user_a, user_b, is_couple, status, couple_requested_by")
    .or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
    .in("status", ["mutual"]);

  const rows = (matches ?? []).map((m: any) => ({
    match_id: m.id,
    other_id: m.user_a === user.id ? m.user_b : m.user_a,
    is_couple: m.is_couple,
    requested_by: m.couple_requested_by as string | null,
  }));

  const otherIds = rows.map((r) => r.other_id);
  const coupleIds = rows.filter((r) => r.is_couple).map((r) => r.match_id);

  const [people, { data: checkins }] = await Promise.all([
    getCards(supabase, otherIds),
    coupleIds.length
      ? supabase
          .from("couple_checkins")
          .select("match_id, author_id, period_month, mood, communication_score")
          .in("match_id", coupleIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const checkinsByMatch = new Map<string, any[]>();
  for (const k of checkins ?? []) {
    if (!checkinsByMatch.has(k.match_id)) checkinsByMatch.set(k.match_id, []);
    checkinsByMatch.get(k.match_id)!.push(k);
  }

  const couples = rows.map((r) => ({
    match_id: r.match_id,
    other_name: people.get(r.other_id)?.display_name ?? null,
    is_couple: r.is_couple,
    requested_by: r.requested_by,
    checkins: checkinsByMatch.get(r.match_id) ?? [],
  }));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <PageHeader
        title="Couple Mode"
        subtitle="Monthly check-ins for relationships that go the distance."
      />
      <CoupleClient meId={user.id} couples={couples} />
    </div>
  );
}
