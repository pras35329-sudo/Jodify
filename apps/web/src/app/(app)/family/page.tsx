import { redirect } from "next/navigation";

import { FamilyClient } from "@/components/family/family-client";
import { PageHeader } from "@/components/page-header";
import { getCards } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Family Mode — Jodify" };

export default async function FamilyPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: asMember }, { data: asGuardian }, { data: sugg }] = await Promise.all([
    supabase.from("family_links").select("guardian_id").eq("member_id", user.id).eq("status", "active"),
    supabase.from("family_links").select("member_id").eq("guardian_id", user.id).eq("status", "active"),
    supabase
      .from("family_suggestions")
      .select("id, guardian_id, candidate_id, note")
      .eq("member_id", user.id)
      .eq("status", "pending"),
  ]);

  // Names for everyone involved.
  const ids = new Set<string>();
  (asMember ?? []).forEach((r: any) => ids.add(r.guardian_id));
  (asGuardian ?? []).forEach((r: any) => ids.add(r.member_id));
  (sugg ?? []).forEach((r: any) => {
    ids.add(r.guardian_id);
    ids.add(r.candidate_id);
  });
  const byId = await getCards(supabase, Array.from(ids));

  const guardians = (asMember ?? []).map((r: any) => ({
    id: r.guardian_id,
    name: byId.get(r.guardian_id)?.display_name ?? null,
  }));
  const members = (asGuardian ?? []).map((r: any) => ({
    id: r.member_id,
    name: byId.get(r.member_id)?.display_name ?? null,
  }));
  const suggestions = (sugg ?? []).map((r: any) => ({
    id: r.id,
    guardian_name: byId.get(r.guardian_id)?.display_name ?? null,
    candidate_id: r.candidate_id,
    candidate_name: byId.get(r.candidate_id)?.display_name ?? null,
    candidate_city: byId.get(r.candidate_id)?.city ?? null,
    note: r.note,
  }));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <PageHeader title="Family Mode" subtitle="Involve family with consent — on your terms." />
      <FamilyClient
        meId={user.id}
        guardians={guardians}
        members={members}
        suggestions={suggestions}
      />
    </div>
  );
}
