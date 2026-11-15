import Link from "next/link";
import { redirect } from "next/navigation";

import { ResearchDashboard, type DashboardData } from "@/components/research/research-dashboard";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Marriage Attitudes Lab — Jodify" };

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

function counts(rows: any[], key: string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const v = r[key] ?? "—";
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()].map(([name, value]) => ({ name, value }));
}

export default async function ResearchPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // survey_responses are admin-read only → use the service-role client.
  const admin = createAdminClient();

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Marriage Attitudes Lab</h1>
            <p className="text-sm text-muted-foreground">
              Why people hesitate — survey insights &amp; personas.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/survey">Open survey</Link>
          </Button>
        </div>

        {await renderBody(admin)}
      </div>
    </main>
  );
}

async function renderBody(admin: ReturnType<typeof createAdminClient>) {
  if (!admin) {
    return (
      <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        The dashboard needs the service-role key (survey data is admin-read only).
        Set <code>SUPABASE_SERVICE_ROLE_KEY</code> for the web app.
      </div>
    );
  }

  const { data: rows } = await admin
    .from("survey_responses")
    .select("answers, age_group, gender, city_tier")
    .limit(5000);

  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-8 text-center">
        <p className="font-medium">No survey responses yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Share the survey link to collect responses, then personas appear here.
        </p>
        <Button asChild className="mt-4">
          <Link href="/survey">Fill the survey</Link>
        </Button>
      </div>
    );
  }

  // Persona clustering via the ML service (best-effort).
  let personas: DashboardData["personas"] = [];
  try {
    const res = await fetch(`${ML_URL}/research/cluster`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responses: rows }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      const data = await res.json();
      personas = (data.clusters ?? []).map((c: any) => ({
        persona: c.persona,
        size: c.size,
        features: c.features ?? [],
      }));
    }
  } catch {
    /* ML offline → demographics only */
  }

  const data: DashboardData = {
    total: rows.length,
    byGender: counts(rows, "gender"),
    byAge: counts(rows, "age_group"),
    byTier: counts(rows, "city_tier"),
    personas,
  };
  return <ResearchDashboard data={data} />;
}
