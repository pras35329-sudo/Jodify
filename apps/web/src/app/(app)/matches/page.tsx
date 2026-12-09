import { MatchesClient } from "@/components/matches/matches-client";
import { PageHeader } from "@/components/page-header";
import { requireOnboarded } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Matches — Jodify" };
export const dynamic = "force-dynamic";

export default async function MatchesPage() {
  await requireOnboarded(createClient(), "onboarding_completed");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <PageHeader
        title="Matches"
        subtitle="A small, curated set each day — every one with a reason you matched."
      />
      <MatchesClient />
    </div>
  );
}
