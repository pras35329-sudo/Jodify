import { BarChart3, ClipboardList } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { ResearchDashboard, type DashboardData } from "@/components/research/research-dashboard";
import { StudyResults } from "@/components/research/study-results";
import { Button } from "@/components/ui/button";
import { mlFetch } from "@/lib/ml";
import { requireUser } from "@/lib/me";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Marriage Attitudes Lab — Jodify" };
export const dynamic = "force-dynamic";

function counts(rows: any[], key: string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const v = r[key] ?? "—";
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return Array.from(m.entries()).map(([name, value]) => ({ name, value }));
}

export default async function ResearchPage({ searchParams }: { searchParams?: { source?: string } }) {
  await requireUser(createClient());
  const source = searchParams?.source === "synthetic" ? "synthetic" : "real";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6">
      <PageHeader
        title="Marriage Attitudes Lab"
        subtitle="Why our generation hesitates to marry — and whether technology helps. Every number here is computed live."
        action={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/survey"><ClipboardList className="h-4 w-4" /> Survey</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/observatory"><BarChart3 className="h-4 w-4" /> Observatory</Link>
            </Button>
          </>
        }
      />

      <div className="inline-flex rounded-xl border bg-card p-1 shadow-sm">
        {(["real", "synthetic"] as const).map((s) => (
          <Link
            key={s}
            href={`/research?source=${s}`}
            className={cn(
              "rounded-lg px-4 py-2 text-sm font-semibold",
              source === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s === "real" ? "Real responses" : "Synthetic demo"}
          </Link>
        ))}
      </div>

      <StudyResults source={source} />
      {await personas(source)}
    </div>
  );
}

async function personas(source: "real" | "synthetic") {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data: rows } = await admin
    .from("survey_responses")
    .select("answers, age_group, gender, city_tier")
    .eq("is_synthetic", source === "synthetic")
    .limit(5000);
  if (!rows || rows.length < 10) return null;

  let clusters: DashboardData["personas"] = [];
  try {
    const res = await mlFetch("/research/cluster", {
      method: "POST",
      body: JSON.stringify({ responses: rows }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      const data = await res.json();
      clusters = (data.clusters ?? []).map((c: any) => ({ persona: c.persona, size: c.size, features: c.features ?? [] }));
    }
  } catch {
    /* ML offline → demographics only */
  }
  const data: DashboardData = {
    total: rows.length,
    byGender: counts(rows, "gender"),
    byAge: counts(rows, "age_group"),
    byTier: counts(rows, "city_tier"),
    personas: clusters,
  };
  return (
    <section className="space-y-3">
      <h2 className="text-xl">Personas (KMeans clustering)</h2>
      <ResearchDashboard data={data} />
    </section>
  );
}
