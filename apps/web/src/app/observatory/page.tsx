import { BarChart3 } from "lucide-react";
import Link from "next/link";

import { EducationScatter, StatesChart, TrendChart } from "@/components/research/observatory-charts";
import { mlFetch } from "@/lib/ml";

export const metadata = {
  title: "Marriage Observatory — Jodify",
  description: "What official NFHS data says about how and why marriage is changing across Indian states.",
};
export const revalidate = 86400;

async function load() {
  try {
    const r = await mlFetch("/observatory", { signal: AbortSignal.timeout(30000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const fmtP = (p: number) => (p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(3)}`);

export default async function ObservatoryPage() {
  const d = await load();
  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link href="/" className="font-display text-xl font-semibold">Jodify</Link>
          <Link href="/survey" className="text-sm font-semibold text-primary hover:underline">Take the survey →</Link>
        </div>
      </div>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <header>
          <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.16em] text-primary">
            <BarChart3 className="h-4 w-4" /> Marriage Observatory
          </p>
          <h1 className="mt-2 text-balance text-4xl leading-tight sm:text-5xl">How marriage is changing in India — by the numbers</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Official National Family Health Survey data for every state across three rounds (2005-06,
            2015-16, 2019-21). The &ldquo;why&rdquo; at population scale — our survey asks individuals.
          </p>
        </header>

        {!d ? (
          <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
            The analysis service isn&apos;t reachable right now. Please try again shortly.
          </p>
        ) : (
          <>
            <section className="rounded-3xl border bg-card p-5 shadow-soft">
              <h2 className="text-2xl">India over 15 years</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Child marriage halved and women&apos;s education rose sharply. Median marriage age rose from{" "}
                {d.national[0]?.median_age_marriage_women} to {d.national.at(-1)?.median_age_marriage_women} — then plateaued.
              </p>
              <TrendChart data={d.national} />
            </section>

            <section className="grid gap-4 md:grid-cols-3">
              {[
                {
                  title: "Education ↔ later marriage",
                  big: `+${d.cross_section.coefficients[0].coef.toFixed(2)} yrs`,
                  text: `per 1 SD more women with secondary education, across ${d.cross_section.n} states (${fmtP(d.cross_section.coefficients[0].p)}, R² = ${d.cross_section.r2}). Bank access adds nothing once education is known.`,
                },
                {
                  title: "Where education rose, so did marriage age",
                  big: `+${(d.first_difference.coefficients[0].coef * 10).toFixed(2)} yrs`,
                  text: `per +10 points of education between NFHS-4 and NFHS-5, comparing each state with itself (${d.first_difference.n} states, ${fmtP(d.first_difference.coefficients[0].p)}).`,
                },
                {
                  title: "Within-state, over 3 rounds",
                  big: `+${(d.panel_fe.education_coef * 10).toFixed(2)} yrs`,
                  text: `per +10 points (two-way fixed effects: state + round, ${d.panel_fe.n_states} states, ${fmtP(d.panel_fe.p)}). Removes culture, religion mix and national shocks.`,
                },
              ].map((c) => (
                <div key={c.title} className="rounded-3xl border bg-card p-5 shadow-soft">
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p className="mt-2 font-display text-4xl font-semibold text-primary">{c.big}</p>
                  <p className="mt-2 text-sm text-muted-foreground">{c.text}</p>
                </div>
              ))}
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-3xl border bg-card p-5 shadow-soft">
                <h2 className="text-xl">Education vs marriage age (NFHS-5)</h2>
                <p className="text-sm text-muted-foreground">Each dot is a state · Spearman ρ = {d.cross_section.spearman_education_vs_age.rho}</p>
                <EducationScatter data={d.states_nfhs5} />
              </div>
              <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-soft">
                <h2 className="text-xl">Not just education</h2>
                <p className="text-sm text-muted-foreground">States marrying earlier or later than their education level predicts — where culture, cost and family norms matter most.</p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="mb-1 font-semibold text-primary">Earlier than predicted</p>
                    {d.cross_section.earlier_than_predicted.map((s: any) => (
                      <p key={s.state} className="flex justify-between"><span>{s.state}</span><span className="tabular-nums text-muted-foreground">{s.residual_years}</span></p>
                    ))}
                  </div>
                  <div>
                    <p className="mb-1 font-semibold text-emerald-600">Later than predicted</p>
                    {d.cross_section.later_than_predicted.map((s: any) => (
                      <p key={s.state} className="flex justify-between"><span>{s.state}</span><span className="tabular-nums text-muted-foreground">+{s.residual_years}</span></p>
                    ))}
                  </div>
                </div>
                <p className="rounded-xl bg-accent/50 p-3 text-xs text-muted-foreground">
                  Reading:{" "}
                  {d.cross_section.earlier_than_predicted.some((s: any) => s.state === "Kerala")
                    ? "Kerala has near-universal women's education yet marries earlier than the model expects — "
                    : "Some highly educated states still marry earlier than the model expects — "}
                  education alone doesn&apos;t explain marriage timing. That gap is what our individual survey is
                  designed to explain.
                </p>
              </div>
            </section>

            <section className="rounded-3xl border bg-card p-5 shadow-soft">
              <h2 className="text-xl">Median age at first marriage (women 25–49), NFHS-5</h2>
              <StatesChart data={d.states_nfhs5} />
            </section>

            <p className="text-xs text-muted-foreground">
              Source: {d.source} State-level associations (ecological) — they motivate, but don&apos;t prove,
              individual causes. Reproduce with <code>python services/ml/observatory_fetch.py</code>.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
