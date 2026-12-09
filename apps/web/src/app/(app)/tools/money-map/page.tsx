import { PageHeader } from "@/components/page-header";
import { MoneyMap } from "@/components/tools/money-map";
import { requireUser } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Money Map — Jodify" };
export const dynamic = "force-dynamic";

export default async function MoneyMapPage() {
  await requireUser(createClient());
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <PageHeader
        title="Money Map"
        subtitle="Cost is the #1 reason people delay marriage. See a realistic plan — and the choices that bring it closer."
      />
      <MoneyMap />
    </div>
  );
}
