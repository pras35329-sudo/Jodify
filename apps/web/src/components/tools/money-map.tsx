"use client";

import { Info, Loader2, PiggyBank, Sparkles, Users, User } from "lucide-react";
import { useState } from "react";
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const STYLES = [
  { value: "court", label: "Court marriage", hint: "~₹55k · 25 guests" },
  { value: "small", label: "Small & intimate", hint: "~₹3 lakh · 75 guests" },
  { value: "traditional", label: "Traditional", hint: "~₹12.5 lakh · 300 guests" },
  { value: "destination", label: "Destination", hint: "~₹27 lakh · 150 guests" },
];

const inr = (n: number) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : `₹${Math.round(n).toLocaleString("en-IN")}`;

function monthLabel(m: number | null) {
  if (m == null) return "beyond 6 years";
  if (m === 0) return "now";
  const d = new Date();
  d.setMonth(d.getMonth() + m);
  return `${d.toLocaleDateString(undefined, { month: "short", year: "numeric" })} (${m} mo)`;
}

type Person = { income: string; expenses: string; savings: string };

export function MoneyMap() {
  const [couple, setCouple] = useState(false);
  const [people, setPeople] = useState<Person[]>([
    { income: "60000", expenses: "35000", savings: "150000" },
    { income: "55000", expenses: "32000", savings: "100000" },
  ]);
  const [style, setStyle] = useState("small");
  const [guests, setGuests] = useState<string>("");
  const [gift, setGift] = useState("0");
  const [emergency, setEmergency] = useState(6);
  const [target, setTarget] = useState(18);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<any>(null);

  const setP = (i: number, k: keyof Person, v: string) =>
    setPeople((prev) => prev.map((p, j) => (j === i ? { ...p, [k]: v.replace(/[^\d]/g, "") } : p)));

  async function run() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/money", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        people: (couple ? people : people.slice(0, 1)).map((p) => ({
          income: Number(p.income || 0),
          expenses: Number(p.expenses || 0),
          savings: Number(p.savings || 0),
        })),
        style,
        guests: guests ? Number(guests) : null,
        family_gift: Number(gift || 0),
        emergency_months: emergency,
        target_month: target,
      }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't run the simulation.");
    setRes(d);
  }

  const pct = res ? Math.round(res.p_ready_by_target * 100) : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      {/* Inputs */}
      <div className="space-y-5 rounded-3xl border bg-card p-5 shadow-soft">
        <div className="inline-flex rounded-xl border p-1">
          {[
            [false, "Just me", User],
            [true, "Me + partner", Users],
          ].map(([val, label, Icon]: any) => (
            <button
              key={label}
              type="button"
              onClick={() => setCouple(val)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold",
                couple === val ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>

        {(couple ? [0, 1] : [0]).map((i) => (
          <div key={i} className="space-y-2">
            <p className="text-sm font-semibold">{couple ? (i === 0 ? "You" : "Your partner") : "Your money (monthly, take-home)"}</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["income", "Income / mo"],
                  ["expenses", "Spending / mo"],
                  ["savings", "Savings now"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="space-y-1">
                  <span className="text-xs text-muted-foreground">{label}</span>
                  <Input inputMode="numeric" value={people[i][k]} onChange={(e) => setP(i, k, e.target.value)} />
                </label>
              ))}
            </div>
          </div>
        ))}

        <div className="space-y-2">
          <p className="text-sm font-semibold">Wedding style</p>
          <div className="grid grid-cols-2 gap-2">
            {STYLES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setStyle(s.value)}
                className={cn(
                  "rounded-xl border p-3 text-left transition-colors",
                  style === s.value ? "border-primary bg-accent" : "hover:bg-accent/50",
                )}
              >
                <span className="block text-sm font-semibold">{s.label}</span>
                <span className="text-xs text-muted-foreground">{s.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Guests (optional)</span>
            <Input inputMode="numeric" placeholder="default for style" value={guests} onChange={(e) => setGuests(e.target.value.replace(/[^\d]/g, ""))} />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Voluntary family gift (₹)</span>
            <Input inputMode="numeric" value={gift} onChange={(e) => setGift(e.target.value.replace(/[^\d]/g, ""))} />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="flex justify-between text-xs text-muted-foreground">
            <span>Target: married within</span>
            <span className="font-semibold text-foreground">{target} months</span>
          </span>
          <input type="range" min={3} max={60} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" />
        </label>
        <label className="block space-y-1">
          <span className="flex justify-between text-xs text-muted-foreground">
            <span>Emergency fund to keep</span>
            <span className="font-semibold text-foreground">{emergency} months of spending</span>
          </span>
          <input type="range" min={0} max={12} value={emergency} onChange={(e) => setEmergency(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" />
        </label>

        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button size="lg" className="w-full" onClick={run} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {busy ? "Simulating 4,000 futures…" : "Show my plan"}
        </Button>
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Dowry is never included — it&apos;s illegal (Dowry Prohibition Act, 1961). Costs are editable
          estimates (Indian wedding surveys range from ~₹12 L to ~₹40 L on average). Planning support,
          not financial advice.
        </p>
      </div>

      {/* Results */}
      <div className="space-y-4">
        {!res ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 rounded-3xl border border-dashed bg-card/50 p-8 text-center">
            <PiggyBank className="h-12 w-12 text-primary" />
            <p className="font-display text-2xl font-semibold">When could you comfortably marry?</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              We simulate 4,000 possible futures — raises, emergencies, job changes, returns — and show
              when your savings cover the wedding, an emergency fund and setting up home.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border bg-gradient-to-br from-accent to-card p-5 shadow-soft">
                <p className="text-sm text-muted-foreground">Chance you&apos;re ready within {res.target_month} months</p>
                <p className={cn("font-display text-6xl font-semibold tabular-nums", pct >= 70 ? "text-emerald-600" : pct >= 40 ? "text-gold-foreground dark:text-gold" : "text-primary")}>
                  {pct}%
                </p>
              </div>
              <div className="rounded-3xl border bg-card p-5 shadow-soft">
                <p className="text-sm text-muted-foreground">Most likely ready</p>
                <p className="font-display text-2xl font-semibold">{monthLabel(res.median_months)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Range: {monthLabel(res.p10_months)} – {monthLabel(res.p90_months)}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                ["Wedding", inr(res.wedding_cost)],
                ["Total target", inr(res.target_today)],
                ["Saving / mo", inr(res.monthly_surplus)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl border bg-card p-3 shadow-sm">
                  <p className="text-xs text-muted-foreground">{k}</p>
                  <p className="font-semibold tabular-nums">{v}</p>
                </div>
              ))}
            </div>

            <div className="rounded-3xl border bg-card p-4 shadow-soft">
              <p className="mb-2 text-sm font-semibold">Savings range vs what you need</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={res.fan.map((f: any) => ({ ...f, band: [f.p10, f.p90] }))} margin={{ left: 10, right: 10 }}>
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} label={{ value: "months", position: "insideBottomRight", offset: -2, fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => inr(v)} tick={{ fontSize: 11 }} width={62} />
                    <Tooltip formatter={(v: any) => (Array.isArray(v) ? `${inr(v[0])} – ${inr(v[1])}` : inr(v))} />
                    <Area type="monotone" dataKey="band" stroke="none" fill="hsl(var(--primary))" fillOpacity={0.15} name="10–90% range" />
                    <Line type="monotone" dataKey="p50" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={false} name="Most likely" />
                    <Line type="monotone" dataKey="target" stroke="hsl(var(--gold))" strokeDasharray="6 4" strokeWidth={2} dot={false} name="What you need" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-4 shadow-soft">
              <p className="mb-2 text-sm font-semibold">What would bring the date closer</p>
              <ul className="space-y-2">
                {res.levers.map((l: any) => (
                  <li key={l.change} className="flex items-center justify-between gap-3 text-sm">
                    <span>{l.change}</span>
                    {l.months_sooner != null && l.months_sooner > 0 ? (
                      <Badge variant="success">{l.months_sooner} mo sooner</Badge>
                    ) : (
                      <Badge variant="outline">{l.delta_p > 0 ? `+${Math.round(l.delta_p * 100)}% chance` : "little change"}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {res.split && (
              <div className="rounded-3xl border bg-card p-4 text-sm shadow-soft">
                <p className="mb-2 font-semibold">Two fair ways to share the wedding cost</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-secondary/60 p-3">
                    <p className="text-xs text-muted-foreground">Equal</p>
                    <p className="font-semibold">You {inr(res.split.equal[0])} · Partner {inr(res.split.equal[1])}</p>
                  </div>
                  <div className="rounded-xl bg-secondary/60 p-3">
                    <p className="text-xs text-muted-foreground">Proportional to income</p>
                    <p className="font-semibold">
                      You {inr(res.split.proportional_to_income[0])} · Partner {inr(res.split.proportional_to_income[1])}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
