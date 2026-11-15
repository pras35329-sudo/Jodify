"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";

import { Field, NativeSelect } from "@/components/form/controls";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  AGE_GROUPS,
  CITY_TIERS,
  SURVEY_GENDERS,
  SURVEY_QUESTIONS,
} from "@/lib/survey";

const LIKERT = [1, 2, 3, 4, 5];

export function SurveyForm() {
  const supabase = createClient();
  const [consent, setConsent] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [age, setAge] = useState<string | null>(null);
  const [gender, setGender] = useState<string | null>(null);
  const [tier, setTier] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answered = Object.keys(answers).length;

  async function submit() {
    if (answered < SURVEY_QUESTIONS.length) {
      return setError("Please answer every question (it's quick!).");
    }
    setSubmitting(true);
    setError(null);
    const { error } = await supabase.from("survey_responses").insert({
      consent: true,
      answers,
      age_group: age,
      gender,
      city_tier: tier,
    });
    setSubmitting(false);
    if (error) return setError(error.message);
    setDone(true);
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-10 text-center">
        <CheckCircle2 className="h-10 w-10 text-emerald-500" />
        <p className="font-medium">Thank you — your response was recorded anonymously.</p>
        <p className="text-sm text-muted-foreground">
          Your answers help the research on why people hesitate to marry.
        </p>
      </div>
    );
  }

  if (!consent) {
    return (
      <div className="space-y-4 rounded-xl border bg-card p-6">
        <h2 className="font-semibold">Before you start</h2>
        <p className="text-sm text-muted-foreground">
          This survey is <strong>anonymous</strong> and separate from any profile.
          It asks about attitudes to marriage for an academic research project. No
          personal identifiers are collected. You can stop anytime.
        </p>
        <Button onClick={() => setConsent(true)}>I consent — start the survey</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        For each statement, pick 1 (strongly disagree) to 5 (strongly agree).
      </p>

      <div className="space-y-4">
        {SURVEY_QUESTIONS.map((q, i) => (
          <div key={q.id} className="rounded-lg border p-3">
            <p className="mb-2 text-sm">
              <span className="text-muted-foreground">{i + 1}. </span>
              {q.text}
            </p>
            <div className="flex gap-2">
              {LIKERT.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setAnswers((p) => ({ ...p, [q.id]: n }))}
                  aria-pressed={answers[q.id] === n}
                  className={cn(
                    "h-9 flex-1 rounded-md border text-sm transition-colors",
                    answers[q.id] === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input hover:bg-accent",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Age group">
          <NativeSelect value={age} onChange={setAge} options={AGE_GROUPS} />
        </Field>
        <Field label="Gender">
          <NativeSelect value={gender} onChange={setGender} options={SURVEY_GENDERS} />
        </Field>
        <Field label="City tier">
          <NativeSelect value={tier} onChange={setTier} options={CITY_TIERS} />
        </Field>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={submitting}>
          {submitting ? "Submitting…" : "Submit anonymously"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {answered}/{SURVEY_QUESTIONS.length} answered
        </span>
      </div>
    </div>
  );
}
