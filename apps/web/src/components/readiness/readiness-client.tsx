"use client";

import { ArrowRight, CalendarClock, Compass, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SURVEY_QUESTIONS } from "@/lib/survey";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = {
  finance: "Money & wedding costs",
  family_pressure: "Family pressure",
  gender_roles: "Unequal roles",
  fear_divorce: "Fear of the wrong partner",
  mental_health: "Feeling overwhelmed",
  app_fatigue: "App burnout",
  safety: "Safety",
  exclusion: "Feeling excluded",
  career: "Career first",
  independence: "Independence",
  childfree: "Kids — not for me / unsure",
};

// Short form: one statement per dimension (repeatable every two weeks).
const SHORT_FORM = (() => {
  const seen = new Set<string>();
  return SURVEY_QUESTIONS.filter((q) => (seen.has(q.dim) ? false : (seen.add(q.dim), true)));
})();

type Checkin = { id: string; kind: string; scores: any; readiness: number; created_at: string };
type Rec = { feature: string; title: string; href: string; why: string; barrier_label: string; tried: boolean };

export function ReadinessClient() {
  const [history, setHistory] = useState<Checkin[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [taking, setTaking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/readiness", { cache: "no-store" });
      const d = await r.json();
      setHistory(d.history ?? []);
      setRecs(d.recommendations ?? []);
      setNextAt(d.next_checkin_at ?? null);
      if (!(d.history ?? []).length) setTaking(true);
    } catch {
      setError("Couldn't load your readiness history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    if (Object.keys(answers).length < SHORT_FORM.length) return setError("Please answer every statement.");
    setSaving(true);
    setError(null);
    const r = await fetch("/api/readiness", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) return setError(d.error ?? "Couldn't save your check-in.");
    setAnswers({});
    setTaking(false);
    await load();
  }

  const latest = history.at(-1);
  const prev = history.length > 1 ? history[history.length - 2] : null;
  const delta = latest && prev ? Math.round((latest.readiness - prev.readiness) * 10) / 10 : null;
  const due = nextAt ? new Date(nextAt).getTime() <= Date.now() : false;
  const chart = useMemo(
    () => history.map((h, i) => ({ n: i === 0 ? "Start" : `#${i + 1}`, readiness: Number(h.readiness) })),
    [history],
  );

  if (loading) return <div className="h-64 animate-pulse rounded-3xl border bg-card" />;

  if (taking) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border bg-accent/40 p-4 text-sm">
          <p className="font-semibold">A 2-minute check-in. Be honest — there are no right answers.</p>
          <p className="mt-1 text-muted-foreground">
            Your answers are private. We use them to suggest what might help, and (anonymously, in
            aggregate) to research whether Jodify actually reduces hesitation.
          </p>
        </div>
        {SHORT_FORM.map((q, i) => (
          <div key={q.id} className="rounded-2xl border bg-card p-4 shadow-sm">
            <p className="mb-3 text-sm font-medium">
              <span className="text-muted-foreground">{i + 1}. </span>
              {q.text}
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={answers[q.id] === v}
                  onClick={() => setAnswers((p) => ({ ...p, [q.id]: v }))}
                  className={cn(
                    "rounded-xl border py-2 text-sm font-semibold transition-colors",
                    answers[q.id] === v ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-accent",
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
              <span>Strongly disagree</span>
              <span>Strongly agree</span>
            </div>
          </div>
        ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button size="lg" onClick={submit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Calculating…" : "See my readiness"}
          </Button>
          {history.length > 0 && (
            <Button size="lg" variant="ghost" onClick={() => setTaking(false)}>
              Cancel
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!latest) return null;
  const barriers = Object.entries(latest.scores?.barriers ?? {}).sort((a: any, b: any) => b[1] - a[1]) as [string, number][];
  const priorities = Object.entries(latest.scores?.priorities ?? {}) as [string, number][];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col items-center justify-center rounded-3xl border bg-gradient-to-br from-accent via-card to-secondary p-6 text-center shadow-soft">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Readiness Index</p>
          <p className="mt-2 font-display text-7xl font-semibold tabular-nums">{Math.round(latest.readiness)}</p>
          <p className="text-sm text-muted-foreground">out of 100 · higher = fewer barriers</p>
          {delta != null && (
            <Badge variant={delta >= 0 ? "success" : "warning"} className="mt-3">
              {delta >= 0 ? <TrendingUp className="mr-1 h-3.5 w-3.5" /> : <TrendingDown className="mr-1 h-3.5 w-3.5" />}
              {delta >= 0 ? "+" : ""}
              {delta} since last check-in
            </Badge>
          )}
          <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarClock className="h-3.5 w-3.5" />
            {due ? "A new check-in is due" : nextAt ? (
              <>Next check-in <LocalTime iso={nextAt} kind="day" /></>
            ) : null}
          </p>
          <Button size="sm" variant={due ? "default" : "outline"} className="mt-3" onClick={() => setTaking(true)}>
            {due ? "Take today's check-in" : "Check in again"}
          </Button>
        </div>

        <div className="rounded-3xl border bg-card p-5 shadow-soft">
          <h2 className="text-xl">What&apos;s holding you back</h2>
          <p className="text-sm text-muted-foreground">Barriers technology can help with — 0 is none, 100 is strong.</p>
          <ul className="mt-4 space-y-2.5">
            {barriers.map(([dim, v]) => (
              <li key={dim}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{LABELS[dim] ?? dim}</span>
                  <span className="font-semibold tabular-nums">{Math.round(v)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className={cn("h-full rounded-full", v >= 60 ? "bg-primary" : v >= 35 ? "bg-gold" : "bg-emerald-500")}
                    style={{ width: `${Math.max(3, v)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {priorities.length > 0 && (
        <div className="rounded-3xl border bg-card p-5 shadow-soft">
          <h2 className="flex items-center gap-2 text-xl">
            <Compass className="h-5 w-5 text-primary" /> What matters to you
          </h2>
          <p className="text-sm text-muted-foreground">
            These are choices, not problems — they don&apos;t lower your index. We use them to match you
            with people who feel the same.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {priorities.map(([dim, v]) => (
              <Badge key={dim} variant={v >= 50 ? "default" : "outline"} className="text-sm">
                {LABELS[dim] ?? dim}: {v >= 75 ? "very important" : v >= 50 ? "important" : "less important"}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {recs.length > 0 && (
        <div>
          <h2 className="mb-3 text-xl">Built for your biggest barriers</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {recs.map((r) => (
              <Link
                key={r.title + r.barrier_label}
                href={r.href}
                className="group flex flex-col gap-1 rounded-2xl border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-primary">{r.barrier_label}</span>
                <span className="flex items-center justify-between font-semibold">
                  {r.title}
                  <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-1" />
                </span>
                <span className="text-sm text-muted-foreground">{r.why}</span>
                {r.tried && <Badge variant="outline" className="mt-1 w-fit">You&apos;ve tried this</Badge>}
              </Link>
            ))}
          </div>
        </div>
      )}

      {chart.length >= 2 && (
        <div className="rounded-3xl border bg-card p-5 shadow-soft">
          <h2 className="text-xl">Your journey</h2>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ left: -20, right: 10, top: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="n" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="readiness" stroke="hsl(var(--primary))" strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
