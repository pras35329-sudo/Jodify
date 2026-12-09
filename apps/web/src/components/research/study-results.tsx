"use client";

import { AlertTriangle, CheckCircle2, FlaskConical, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const LABEL: Record<string, string> = {
  finance: "Money & costs",
  family_pressure: "Family pressure",
  gender_roles: "Unequal roles",
  fear_divorce: "Fear of wrong partner",
  career: "Career first",
  independence: "Independence",
  childfree: "Kids",
  mental_health: "Overwhelmed",
  app_fatigue: "App burnout",
  safety: "Safety",
  exclusion: "Exclusion",
};
const lab = (d: string) => LABEL[d] ?? d;
const p = (v: number | null | undefined) => (v == null ? "—" : v < 0.001 ? "<.001" : v.toFixed(3));
const TARGET_N = 150;

function Section({ title, rq, children, note }: { title: string; rq?: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-3xl border bg-card p-5 shadow-soft">
      {rq && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{rq}</p>}
      <h2 className="text-xl">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Underpowered({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-secondary/60 p-3 text-sm text-muted-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      {text}
    </p>
  );
}

function Table({ head, rows }: { head: string[]; rows: (React.ReactNode[] & { hl?: boolean })[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            {head.map((h) => (
              <th key={h} className="py-2 pr-3 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cn("border-b last:border-0", (r as any).hl && "bg-primary/5 font-medium")}>
              {r.map((c, j) => (
                <td key={j} className="py-2 pr-3 tabular-nums">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StudyResults({ source }: { source: "real" | "synthetic" }) {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setD(null);
    fetch(`/api/research/results?source=${source}`, { cache: "no-store" })
      .then((r) => r.json())
      .then(setD)
      .catch(() => setError("Couldn't load results."));
  }, [source]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!d) {
    return (
      <div className="flex items-center gap-2 rounded-3xl border bg-card p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Running the analysis…
      </div>
    );
  }

  const s = d.survey ?? {};
  const desc: any[] = s.descriptives ?? [];
  const rel = s.reliability;
  const st = s.structure;
  const gd = s.group_differences;
  const intent = s.intention;
  const val = d.validation;
  const safety = d.safety;

  return (
    <div className="space-y-5">
      {source === "synthetic" && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Synthetic demo data</strong> (generated, not real people; the intention outcome is simulated). Shown only
            to demonstrate the analysis pipeline — never report these as findings.
          </span>
        </div>
      )}

      <Section title="Sample & data quality" rq="Study">
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["Submitted", s.n_submitted ?? 0],
            ["Valid", s.n_valid ?? 0],
            ["Failed attention / too fast", (s.dropped?.attention ?? 0) + (s.dropped?.too_fast ?? 0)],
            ["Straight-lined / incomplete", (s.dropped?.straight_lined ?? 0) + (s.dropped?.incomplete ?? 0)],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-2xl bg-secondary/50 p-3">
              <p className="text-xs text-muted-foreground">{k}</p>
              <p className="font-display text-2xl font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        {source === "real" && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-muted-foreground">
              <span>Progress to a reliable sample</span>
              <span>{s.n_valid ?? 0} / {TARGET_N}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ((s.n_valid ?? 0) / TARGET_N) * 100)}%` }} />
            </div>
          </div>
        )}
      </Section>

      {desc.length > 0 && (
        <Section title="Which barriers do people report most?" rq="RQ1 · Descriptives" note="Mean agreement (1–5). Darker bars are removable barriers; lighter are personal priorities.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={desc.map((r) => ({ ...r, name: lab(r.dimension) }))} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
                <XAxis type="number" domain={[1, 5]} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} interval={0} />
                <Tooltip formatter={(v: any, _n: any, item: any) => [`${v} (SD ${item.payload.sd}) · ${item.payload.pct_agree}% agree`, "Mean"]} />
                <Bar dataKey="mean" fill="hsl(var(--primary))" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}

      {rel && (
        <Section title="Is the questionnaire reliable?" rq="RQ2 · Psychometrics" note="Cronbach's α ≥ 0.70 is acceptable; ≥ 0.60 is common for 2-item scales. KMO ≥ 0.60 and Bartlett p < .05 mean factor analysis is appropriate.">
          <div className="grid gap-4 md:grid-cols-2">
            <Table
              head={["Dimension", "Items", "α", "Inter-item r"]}
              rows={rel.per_dimension.map((r: any) => [lab(r.dimension), r.items, r.alpha ?? "—", r.inter_item_r ?? "—"])}
            />
            <div className="space-y-2 text-sm">
              <p>Overall barrier scale α: <strong>{rel.overall_barrier_scale_alpha ?? "—"}</strong></p>
              {st ? (
                <>
                  <p>KMO: <strong>{st.kmo}</strong> · Bartlett χ²({st.bartlett_df}) = {st.bartlett_chi2}, p {p(st.bartlett_p)}</p>
                  <p>Exploratory factor analysis: <strong>{st.n_factors}</strong> factors (eigenvalue &gt; 1) explain <strong>{st.variance_explained_pct}%</strong> of variance.</p>
                  <p>Paired items loading on the same factor: <strong>{st.paired_items_same_factor}</strong> — evidence the dimensions are distinct.</p>
                </>
              ) : (
                <Underpowered text="Factor analysis needs at least 30 valid responses." />
              )}
            </div>
          </div>
        </Section>
      )}

      <Section title="Who differs?" rq="RQ3 · Group differences" note="Mann–Whitney U (women vs men) with Holm correction for 11 tests; effect r: 0.1 small, 0.3 medium, 0.5 large.">
        {gd?.gender?.length ? (
          <Table
            head={["Dimension", "Women", "Men", "r", "p (Holm)"]}
            rows={gd.gender.map((r: any) => Object.assign([lab(r.dimension), r.women_mean, r.men_mean, r.effect_r, p(r.p_holm)], { hl: r.significant }))}
          />
        ) : (
          <Underpowered text="Needs at least 30 valid responses with 5+ women and 5+ men." />
        )}
      </Section>

      <Section
        title="What predicts lower intention to marry?"
        rq="RQ4 · The core question"
        note="Logistic regression: P(wants to marry within 3 years) on standardised barrier scores. Odds ratio < 1 means that barrier lowers marriage intention."
      >
        {intent && !intent.underpowered ? (
          <>
            <Table
              head={["Barrier", "Odds ratio", "95% CI", "p"]}
              rows={intent.coefficients.map((c: any) =>
                Object.assign([lab(c.dimension), c.odds_ratio, c.ci95 ? `${c.ci95[0]} – ${c.ci95[1]}` : "—", p(c.p)], {
                  hl: c.p != null && c.p < 0.05,
                }),
              )}
            />
            <p className="mt-3 text-sm text-muted-foreground">
              n = {intent.n} · {Math.round(intent.positive_rate * 100)}% intend to marry within 3 years · pseudo-R² = {intent.pseudo_r2 ?? "—"} ({intent.method})
            </p>
          </>
        ) : (
          <Underpowered text={intent?.note ?? "Needs at least 30 valid responses that include the intention question."} />
        )}
      </Section>

      <Section title="Does Jodify actually help?" rq="RQ5 · Evaluation">
        <div className="space-y-2 rounded-2xl bg-secondary/40 p-4 text-sm">
          <p className="font-semibold">Readiness Index before → after</p>
          {d.readiness && !d.readiness.underpowered ? (
            <p>First {d.readiness.mean_b} → latest <strong>{d.readiness.mean_a}</strong> · Wilcoxon p {p(d.readiness.p)} (n = {d.readiness.n})</p>
          ) : (
            <p className="text-muted-foreground">{d.readiness?.users_with_two_checkins ?? 0} users with 2+ check-ins — needs 6+.</p>
          )}
          {val?.aipw && (
            <p className="pt-2 text-xs text-muted-foreground">
              <FlaskConical className="mr-1 inline h-3.5 w-3.5" />
              Method check on simulated data (true effect {val.true_effect}): naive {val.naive} · AIPW {val.aipw.ate} [{val.aipw.ci95.join(", ")}] · encouragement CACE {val.encouragement?.cace} — the causal estimators recover the truth, the naive one doesn&apos;t.
            </p>
          )}
        </div>
      </Section>

      {safety && (
        <Section
          title="Safe conversations: dowry / scam / toxicity detection"
          rq="NLP evaluation"
          note={`${safety.dataset.n} English + Hinglish messages from ${safety.dataset.templates} templates. Cross-validation splits by template (no leakage); the challenge set is ${safety.dataset.challenge_n} hand-written messages never used in training.`}
        >
          <Table
            head={["Model", "Grouped CV macro-F1", "Challenge macro-F1", "Challenge accuracy"]}
            rows={Object.keys(safety.grouped_cv).map((m) =>
              Object.assign(
                [
                  { rules: "Keyword rules", tfidf_lr: "TF-IDF + LogReg", minilm_lr: "MiniLM + LogReg", ensemble: "Ensemble (deployed)" }[m] ?? m,
                  `${safety.grouped_cv[m].macro_f1_mean} ± ${safety.grouped_cv[m].macro_f1_sd}`,
                  safety.challenge[m].macro_f1,
                  safety.challenge[m].accuracy,
                ],
                { hl: m === "ensemble" },
              ),
            )}
          />
          {safety.challenge_errors?.ensemble?.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">Error analysis — what the deployed model still gets wrong</summary>
              <ul className="mt-2 space-y-1">
                {safety.challenge_errors.ensemble.map((e: any, i: number) => (
                  <li key={i} className="text-muted-foreground">
                    &ldquo;{e.text}&rdquo; — true <Badge variant="outline">{e.true}</Badge> predicted <Badge variant="warning">{e.pred}</Badge>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>
      )}

      {source === "real" && (s.n_valid ?? 0) >= TARGET_N && (
        <p className="flex items-center gap-2 text-sm text-emerald-600">
          <CheckCircle2 className="h-4 w-4" /> Sample target reached — results are reportable.
        </p>
      )}
    </div>
  );
}
