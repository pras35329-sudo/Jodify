import { LikesClient } from "@/components/likes/likes-client";
import { PageHeader } from "@/components/page-header";
import { requireOnboarded } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Likes — Jodify" };
export const dynamic = "force-dynamic";

export default async function LikesPage() {
  await requireOnboarded(createClient(), "onboarding_completed");
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <PageHeader
        title="Likes"
        subtitle="See who likes you, read why you'd match, then accept or decline. Chat opens only when you both say yes."
      />
      <LikesClient />
    </div>
  );
}
