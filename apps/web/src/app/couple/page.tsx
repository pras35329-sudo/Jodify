import Link from "next/link";
import { redirect } from "next/navigation";

import { CoupleClient } from "@/components/couple/couple-client";
import { Button } from "@/components/ui/button";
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
    .select("id, user_a, user_b, is_couple, status")
    .or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
    .in("status", ["mutual"]);

  const rows = (matches ?? []).map((m: any) => ({
    match_id: m.id,
    other_id: m.user_a === user.id ? m.user_b : m.user_a,
    is_couple: m.is_couple,
  }));

  const otherIds = rows.map((r) => r.other_id);
  const coupleIds = rows.filter((r) => r.is_couple).map((r) => r.match_id);

  const [{ data: profiles }, { data: checkins }] = await Promise.all([
    otherIds.length
      ? supabase.from("profiles").select("id, display_name").in("id", otherIds)
      : Promise.resolve({ data: [] as any[] }),
    coupleIds.length
      ? supabase
          .from("couple_checkins")
          .select("match_id, period_month, mood, communication_score")
          .in("match_id", coupleIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const nameById = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name]));
  const checkinsByMatch = new Map<string, any[]>();
  for (const k of checkins ?? []) {
    if (!checkinsByMatch.has(k.match_id)) checkinsByMatch.set(k.match_id, []);
    checkinsByMatch.get(k.match_id)!.push(k);
  }

  const couples = rows.map((r) => ({
    match_id: r.match_id,
    other_name: nameById.get(r.other_id) ?? null,
    is_couple: r.is_couple,
    checkins: checkinsByMatch.get(r.match_id) ?? [],
  }));

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Couple Mode</h1>
            <p className="text-sm text-muted-foreground">
              Monthly check-ins for relationships that go the distance.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/account">Back</Link>
          </Button>
        </div>
        <CoupleClient meId={user.id} couples={couples} />
      </div>
    </main>
  );
}
