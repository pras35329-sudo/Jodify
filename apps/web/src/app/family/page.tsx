import Link from "next/link";
import { redirect } from "next/navigation";

import { FamilyClient } from "@/components/family/family-client";
import { Button } from "@/components/ui/button";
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
  const { data: profiles } = ids.size
    ? await supabase.from("profiles").select("id, display_name, city").in("id", [...ids])
    : { data: [] as any[] };
  const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));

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
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Family Mode</h1>
            <p className="text-sm text-muted-foreground">
              Involve family with consent — on your terms.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/account">Back</Link>
          </Button>
        </div>
        <FamilyClient
          meId={user.id}
          guardians={guardians}
          members={members}
          suggestions={suggestions}
        />
      </div>
    </main>
  );
}
