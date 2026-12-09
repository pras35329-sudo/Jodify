import { NextResponse } from "next/server";

import { mlFetch } from "@/lib/ml";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const num = (v: unknown, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
};

/** Money Map: Monte Carlo "when could we comfortably marry?" (F4 / cost barrier). */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const people = (Array.isArray(body.people) ? body.people : []).slice(0, 2).map((p: any) => ({
    income: num(p?.income, 1e8),
    expenses: num(p?.expenses, 1e8),
    savings: num(p?.savings, 1e10),
  }));
  if (!people.length || people.every((p: any) => p.income === 0)) {
    return NextResponse.json({ error: "Add at least one monthly income." }, { status: 400 });
  }
  const plan = {
    people,
    style: ["court", "small", "traditional", "destination"].includes(body.style) ? body.style : "small",
    guests: body.guests ? Math.min(Math.max(Number(body.guests) || 0, 2), 2000) : null,
    wedding_cost: body.wedding_cost ? num(body.wedding_cost, 1e9) : null,
    family_gift: num(body.family_gift, 1e9),
    emergency_months: Math.min(Math.max(Number(body.emergency_months ?? 6), 0), 12),
    target_month: Math.min(Math.max(Number(body.target_month ?? 18), 1), 72),
  };

  try {
    const r = await mlFetch("/money/simulate", {
      method: "POST",
      body: JSON.stringify(plan),
      signal: AbortSignal.timeout(30000),
    });
    const data = await r.json();
    if (!r.ok) return NextResponse.json({ error: data.detail ?? "Simulation failed" }, { status: 400 });
    await supabase.rpc("log_feature", { p_feature: "money_map" });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "The planning service isn't reachable right now." }, { status: 502 });
  }
}
