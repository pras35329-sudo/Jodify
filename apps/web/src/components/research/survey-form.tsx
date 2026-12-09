"use client";

import { CheckCircle2, Copy, Share2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { Field, NativeSelect } from "@/components/form/controls";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  AGE_GROUPS,
  ATTENTION_ITEM,
  CITY_TIERS,
  EDUCATION,
  EMPLOYMENT,
  INTENT_ITEM,
  RELATIONSHIP_STATUS,
  SURVEY_GENDERS,
  SURVEY_QUESTIONS,
  SURVEY_VERSION,
  WANT_MARRIAGE,
} from "@/lib/survey";

const LIKERT = [
  { v: 1, l: "Strongly disagree" },
  { v: 2, l: "Disagree" },
  { v: 3, l: "Neutral" },
  { v: 4, l: "Agree" },
  { v: 5, l: "Strongly agree" },
];

type Item = { id: string; text: string };

export function SurveyForm() {
  const supabase = useMemo(() => createClient(), []);
  const startedAt = useRef<number>(0);
  const [consent, setConsent] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [demo, setDemo] = useState<Record<string, string | null>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Barrier items with the attention check placed mid-way, then the outcome item.
  const items: Item[] = useMemo(() => {
    const list: Item[] = [...SURVEY_QUESTIONS];
    list.splice(ATTENTION_ITEM.insertAfter, 0, ATTENTION_ITEM);
    return [...list, INTENT_ITEM];
  }, []);
  const answered = items.filter((q) => answers[q.id] != null).length;
  const setD = (k: string) => (v: string | null) => setDemo((p) => ({ ...p, [k]: v }));

  async function submit() {
    if (answered < items.length) return setError("Please answer every statement (it's quick!).");
    if (!demo.want_marriage) return setError("Please tell us whether you want to marry someday.");
    setSubmitting(true);
    setError(null);
    const barrierAnswers = Object.fromEntries(SURVEY_QUESTIONS.map((q) => [q.id, answers[q.id]]));
    const { error } = await supabase.from("survey_responses").insert({
      consent: true,
      answers: barrierAnswers,
      age_group: demo.age_group ?? null,
      gender: demo.gender ?? null,
      city_tier: demo.city_tier ?? null,
      outcome: {
        intent_3y: answers[INTENT_ITEM.id],
        want_marriage: demo.want_marriage,
        relationship_status: demo.relationship_status ?? null,
        education: demo.education ?? null,
        employment: demo.employment ?? null,
      },
      meta: {
        version: SURVEY_VERSION,
        duration_ms: Date.now() - startedAt.current,
        attention_ok: answers[ATTENTION_ITEM.id] === ATTENTION_ITEM.expected,
        source: typeof document !== "undefined" && document.referrer ? "link" : "direct",
      },
    });
    setSubmitting(false);
    if (error) return setError(error.message);
    setDone(true);
  }

  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/survey` : "/survey";
  const shareText = `I just took a 3-minute anonymous survey on why our generation hesitates to marry — for a final-year research project. Takes 3 min: ${shareUrl}`;

  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border bg-card p-10 text-center shadow-soft animate-pop-in">
        <CheckCircle2 className="h-12 w-12 text-emerald-500" />
        <h2 className="text-2xl">Thank you — recorded anonymously.</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Every response makes the research stronger. Could you share it with friends? We need at
          least 150 people for reliable results.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">
              <Share2 className="h-4 w-4" /> Share on WhatsApp
            </a>
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
              } catch {
                /* clipboard blocked */
              }
            }}
          >
            <Copy className="h-4 w-4" /> {copied ? "Link copied" : "Copy link"}
          </Button>
        </div>
      </div>
    );
  }

  if (!consent) {
    return (
      <div className="space-y-4 rounded-3xl border bg-card p-6 shadow-soft">
        <h2 className="text-xl">Before you start</h2>
        <ul className="space-y-1.5 text-sm text-muted-foreground">
          <li>• <strong className="text-foreground">Anonymous</strong> — no name, email, phone or account. Not linked to any profile.</li>
          <li>• About your <strong className="text-foreground">attitudes to marriage</strong>, for an academic research project.</li>
          <li>• ~3 minutes, 23 short statements. You can stop anytime; nothing is saved until you submit.</li>
          <li>• Results are only ever reported as group statistics.</li>
          <li>• You must be 18 or older.</li>
        </ul>
        <Button
          onClick={() => {
            startedAt.current = Date.now();
            setConsent(true);
          }}
        >
          I&apos;m 18+ and I consent — start
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="sticky top-2 z-10 rounded-2xl border bg-background/90 p-3 shadow-sm backdrop-blur">
        <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
          <span>How much do you agree?</span>
          <span className="tabular-nums">{answered}/{items.length}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(answered / items.length) * 100}%` }} />
        </div>
      </div>

      <div className="space-y-3">
        {items.map((q, i) => (
          <div
            key={q.id}
            className={cn("rounded-2xl border bg-card p-4 shadow-sm", q.id === INTENT_ITEM.id && "border-primary/40")}
          >
            <p className="mb-3 text-sm font-medium">
              <span className="text-muted-foreground">{i + 1}. </span>
              {q.text}
            </p>
            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={q.text}>
              {LIKERT.map(({ v, l }) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={answers[q.id] === v}
                  title={l}
                  onClick={() => setAnswers((p) => ({ ...p, [q.id]: v }))}
                  className={cn(
                    "flex flex-col items-center rounded-xl border py-2 text-sm font-semibold transition-colors",
                    answers[q.id] === v ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-accent",
                  )}
                >
                  {v}
                  <span className="hidden text-[10px] font-normal opacity-80 sm:block">{l}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm">
        <p className="text-sm font-semibold">A little about you (all anonymous)</p>
        <Field label="Do you want to get married someday?">
          <NativeSelect value={demo.want_marriage ?? null} onChange={setD("want_marriage")} options={WANT_MARRIAGE} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Age group"><NativeSelect value={demo.age_group ?? null} onChange={setD("age_group")} options={AGE_GROUPS} /></Field>
          <Field label="Gender"><NativeSelect value={demo.gender ?? null} onChange={setD("gender")} options={SURVEY_GENDERS} /></Field>
          <Field label="City tier"><NativeSelect value={demo.city_tier ?? null} onChange={setD("city_tier")} options={CITY_TIERS} /></Field>
          <Field label="Relationship status"><NativeSelect value={demo.relationship_status ?? null} onChange={setD("relationship_status")} options={RELATIONSHIP_STATUS} /></Field>
          <Field label="Education"><NativeSelect value={demo.education ?? null} onChange={setD("education")} options={EDUCATION} /></Field>
          <Field label="Work"><NativeSelect value={demo.employment ?? null} onChange={setD("employment")} options={EMPLOYMENT} /></Field>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button size="lg" onClick={submit} disabled={submitting} className="w-full sm:w-auto">
        {submitting ? "Submitting…" : "Submit anonymously"}
      </Button>
    </div>
  );
}
