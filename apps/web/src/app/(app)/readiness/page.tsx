import { PageHeader } from "@/components/page-header";
import { ReadinessClient } from "@/components/readiness/readiness-client";
import { requireUser } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Readiness — Jodify" };
export const dynamic = "force-dynamic";

export default async function ReadinessPage() {
  await requireUser(createClient());
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6">
      <PageHeader
        title="Your readiness"
        subtitle="Not 'are you ready to marry?' — but what's in the way, and what might help. Check in every two weeks."
      />
      <ReadinessClient />
    </div>
  );
}
