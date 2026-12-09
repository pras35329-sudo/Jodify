"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { BioAssist } from "@/components/bio-assist";
import { PhotoUploader } from "@/components/photo-uploader";
import {
  ChoiceChips,
  Field,
  MultiChips,
  NativeSelect,
  ScaleInput,
  TagInput,
  Toggle,
} from "@/components/form/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import {
  BIG_FIVE,
  BP_CAREER,
  BP_CHORES,
  BP_FINANCES,
  BP_LIVING,
  BP_PARENTS,
  BP_SURNAME,
  CONFLICT_SCENARIOS,
  CITY_TIERS,
  DIETS,
  GENDERS,
  INTENTS,
  KIDS,
  LIFE_VALUES,
  MANAGED_BY,
  ORIENTATIONS,
  PRONOUNS,
  RELOCATION,
  TIMELINES,
  WEDDING_BUDGET,
  WEDDING_STYLES,
  WHO_PAYS_DATES,
} from "@/lib/profile";

// The whole wizard state is one flat-ish object; questionnaire sections are
// nested JSONB blobs saved to questionnaire_answers.
export type WizardState = Record<string, any>;

const STEPS = [
  "Identity",
  "Basics",
  "Photos",
  "About you",
  "Conflict style",
  "Life Blueprint",
  "Privacy",
] as const;

function ageFrom(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

/**
 * Required answers per step. Without these, the hard filters in
 * match_candidates can never return anyone (e.g. no DOB or no "interested in"),
 * so we block "continue" with a clear message instead of failing silently.
 */
function validateStep(step: number, s: WizardState): string | null {
  if (step === 0) {
    if (!s.gender) return "Please choose how you describe your gender.";
    if (s.gender === "self_describe" && !s.gender_self_describe?.trim())
      return "Please add how you describe your gender.";
    if (!s.interested_in?.length) return "Please pick at least one gender you're interested in.";
    if (!s.relationship_intent) return "Please tell us what you're looking for.";
    if (!s.marriage_timeline) return "Please pick a marriage timeline (\"Just exploring\" is fine).";
    if (!s.kids) return "Please choose an answer about kids (\"Unsure\" is fine).";
    if ((s.age_min ?? 18) > (s.age_max ?? 60)) return "Your minimum age can't be above your maximum.";
  }
  if (step === 1) {
    if (!s.display_name?.trim() || s.display_name.trim().length < 2)
      return "Please add a display name (at least 2 characters).";
    if (!s.date_of_birth) return "Please add your date of birth.";
    const age = ageFrom(s.date_of_birth);
    if (age === null) return "That date of birth doesn't look right.";
    if (age < 18) return "You must be at least 18 to use Jodify.";
    if (age > 100) return "Please check your date of birth.";
    if (!s.city?.trim()) return "Please add your city — it helps us suggest people near you.";
  }
  return null;
}

/**
 * Resume where the person left off: the first step with a missing required
 * answer, otherwise the furthest step they reached (saved after every step).
 * A finished profile opens at step 0 in "edit" mode.
 */
function firstIncompleteStep(s: WizardState): number {
  for (const step of [0, 1]) if (validateStep(step, s)) return step;
  if (s.onboarding_completed) return 0;
  return Math.min(Math.max(Number(s.onboarding_step) || 2, 2), STEPS.length - 1);
}

export function OnboardingWizard({
  userId,
  initial,
}: {
  userId: string;
  initial: WizardState;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [step, setStep] = useState(() => firstIncompleteStep(initial));
  const [s, setS] = useState<WizardState>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<WizardState>) => setS((p) => ({ ...p, ...patch }));
  const setQ = (section: string, patch: Record<string, any>) =>
    setS((p) => ({ ...p, [section]: { ...(p[section] ?? {}), ...patch } }));

  async function persistStep(): Promise<boolean> {
    setError(null);
    const invalid = validateStep(step, s);
    if (invalid) {
      setError(invalid);
      return false;
    }

    try {
      if (step === 0) {
        await update("profiles", {
          gender: s.gender,
          gender_self_describe: s.gender_self_describe,
          pronouns: s.pronouns,
          pronouns_custom: s.pronouns_custom,
          relationship_intent: s.relationship_intent,
          marriage_timeline: s.marriage_timeline,
          kids: s.kids,
          managed_by: s.managed_by,
        });
        await upsert("identity", "user_id", {
          user_id: userId,
          orientation: s.orientation,
          orientation_self_describe: s.orientation_self_describe,
        });
        await upsert("preferences", "user_id", {
          user_id: userId,
          interested_in: s.interested_in ?? [],
          age_min: s.age_min ?? 18,
          age_max: s.age_max ?? 60,
          acceptable_intents: s.acceptable_intents ?? [],
        });
      } else if (step === 1) {
        await update("profiles", {
          display_name: s.display_name,
          full_name: s.full_name,
          date_of_birth: s.date_of_birth,
          bio: s.bio,
          interests: s.interests ?? [],
          city: s.city,
          city_tier: s.city_tier,
          profession: s.profession,
          workplace: s.workplace?.trim() || null,
          education: s.education,
          mother_tongue: s.mother_tongue,
          diet: s.diet,
          religion: s.religion,
          community: s.community,
          relocation_willingness: s.relocation_willingness,
          height_cm: s.height_cm,
        });
      } else if (step === 2) {
        // Photos are saved as they upload; nothing to persist here.
      } else if (step === 3) {
        await upsertQ("personality_values", s.q_personality ?? {});
        await upsertQ("financial", s.q_financial ?? {});
        await upsertQ("wedding", s.q_wedding ?? {});
        await update("profiles", { no_dowry_pledge: !!s.no_dowry_pledge });
      } else if (step === 4) {
        await upsertQ("conflict", s.q_conflict ?? {});
      } else if (step === 5) {
        await upsert("blueprint", "user_id", {
          user_id: userId,
          career_after_marriage: s.bp_career,
          living_arrangement: s.bp_living,
          chores_split: s.bp_chores,
          finances: s.bp_finances,
          relocation: s.bp_relocation,
          surname_change: s.bp_surname,
          caring_for_parents: s.bp_parents,
        });
      } else if (step === 6) {
        await update("profiles", {
          is_discoverable: s.is_discoverable ?? true,
          discreet_mode: !!s.discreet_mode,
          photo_blur_until_match: !!s.photo_blur_until_match,
          hide_from_city: !!s.hide_from_city,
          hide_from_employer: !!s.hide_from_employer,
        });
        await upsert("identity", "user_id", {
          user_id: userId,
          show_orientation_publicly: !!s.show_orientation_publicly,
          show_gender_history_publicly: !!s.show_gender_history_publicly,
        });
      }
      return true;
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong saving your answers.");
      return false;
    }
  }

  async function update(table: string, values: Record<string, any>) {
    const { error } = await supabase.from(table).update(values).eq("id", userId);
    if (error) throw error;
  }
  async function upsert(table: string, onConflict: string, values: Record<string, any>) {
    const { error } = await supabase.from(table).upsert(values, { onConflict });
    if (error) throw error;
  }
  async function upsertQ(section: string, answers: Record<string, any>) {
    const { error } = await supabase
      .from("questionnaire_answers")
      .upsert(
        { user_id: userId, section, answers, completed_at: new Date().toISOString() },
        { onConflict: "user_id,section" },
      );
    if (error) throw error;
  }

  async function next() {
    setSaving(true);
    const ok = await persistStep();
    if (ok && !s.onboarding_completed) {
      // Remember progress so a later visit resumes here (best-effort).
      const reached = Math.max(Number(s.onboarding_step) || 0, step + 1);
      await supabase.from("profiles").update({ onboarding_step: reached }).eq("id", userId);
      set({ onboarding_step: reached });
    }
    setSaving(false);
    if (!ok) return;
    if (step < STEPS.length - 1) {
      setStep((x) => x + 1);
      window.scrollTo({ top: 0 });
    } else {
      await finish();
    }
  }

  async function finish() {
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ onboarding_completed: true, onboarding_step: STEPS.length })
      .eq("id", userId);
    if (error) {
      setSaving(false);
      return setError(error.message);
    }
    // Compute the semantic embedding now, so matching can use it immediately.
    await fetch("/api/profile/embed", { method: "POST" }).catch(() => undefined);
    setSaving(false);
    router.push("/matches");
    router.refresh();
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      {/* Stepper */}
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="mt-1 text-3xl sm:text-4xl">{STEPS[step]}</h1>
        <ol className="mt-5 flex gap-1.5" aria-label="Onboarding progress">
          {STEPS.map((label, i) => (
            <li key={label} className="flex-1">
              <button
                type="button"
                disabled={i > step || saving}
                onClick={() => setStep(i)}
                aria-current={i === step ? "step" : undefined}
                title={label}
                className={`block h-1.5 w-full rounded-full transition-colors ${
                  i < step ? "bg-primary" : i === step ? "bg-primary/60" : "bg-secondary"
                } disabled:cursor-default`}
              />
            </li>
          ))}
        </ol>
      </div>

      <div className="animate-fade-up space-y-6 rounded-3xl border bg-card p-5 shadow-soft sm:p-7" key={step}>
        {step === 0 && <IdentityStep s={s} set={set} />}
        {step === 1 && (
          <BasicsStep s={s} set={set} />
        )}
        {step === 2 && <PhotosStep userId={userId} />}
        {step === 3 && <AboutStep s={s} setQ={setQ} set={set} />}
        {step === 4 && <ConflictStep s={s} setQ={setQ} />}
        {step === 5 && <BlueprintStep s={s} set={set} />}
        {step === 6 && <PrivacyStep s={s} set={set} />}
      </div>

      {error && <p className="mt-6 text-sm text-destructive">{error}</p>}

      <div className="mt-8 flex items-center justify-between">
        <Button
          variant="ghost"
          onClick={() => setStep((x) => Math.max(0, x - 1))}
          disabled={step === 0 || saving}
        >
          Back
        </Button>
        <Button onClick={next} disabled={saving}>
          {saving
            ? "Saving…"
            : step === STEPS.length - 1
              ? "Finish"
              : "Save & continue"}
        </Button>
      </div>
    </div>
  );
}

/* ----------------------------- Steps ----------------------------- */

function IdentityStep({ s, set }: { s: WizardState; set: (p: any) => void }) {
  return (
    <>
      <Field label="How do you describe your gender?">
        <ChoiceChips
          value={s.gender}
          onChange={(v) => set({ gender: v })}
          options={GENDERS}
        />
        {s.gender === "self_describe" && (
          <Input
            className="mt-2"
            placeholder="Describe your gender"
            value={s.gender_self_describe ?? ""}
            onChange={(e) => set({ gender_self_describe: e.target.value })}
          />
        )}
      </Field>

      <Field label="Your pronouns">
        <ChoiceChips
          value={s.pronouns}
          onChange={(v) => set({ pronouns: v })}
          options={PRONOUNS}
        />
        {s.pronouns === "custom" && (
          <Input
            className="mt-2"
            placeholder="e.g. ze/zir"
            value={s.pronouns_custom ?? ""}
            onChange={(e) => set({ pronouns_custom: e.target.value })}
          />
        )}
      </Field>

      <Field
        label="Your orientation"
        description="Private by default. You choose later whether to show it on your profile."
      >
        <ChoiceChips
          value={s.orientation}
          onChange={(v) => set({ orientation: v })}
          options={ORIENTATIONS}
        />
        {s.orientation === "self_describe" && (
          <Input
            className="mt-2"
            placeholder="Describe your orientation"
            value={s.orientation_self_describe ?? ""}
            onChange={(e) => set({ orientation_self_describe: e.target.value })}
          />
        )}
      </Field>

      <Field label="I'm interested in" description="Select all that apply.">
        <MultiChips
          values={s.interested_in ?? []}
          onChange={(v) => set({ interested_in: v })}
          options={GENDERS.filter((g) => g.value !== "self_describe")}
        />
      </Field>

      <Field label="What are you looking for?">
        <ChoiceChips
          value={s.relationship_intent}
          onChange={(v) => set({ relationship_intent: v })}
          options={INTENTS}
        />
      </Field>

      <Field label="Marriage timeline">
        <ChoiceChips
          value={s.marriage_timeline}
          onChange={(v) => set({ marriage_timeline: v })}
          options={TIMELINES}
        />
      </Field>

      <Field label="Kids">
        <ChoiceChips
          value={s.kids}
          onChange={(v) => set({ kids: v })}
          options={KIDS}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Age range you're open to">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={18}
              value={s.age_min ?? 18}
              onChange={(e) => set({ age_min: Number(e.target.value) })}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              type="number"
              min={18}
              value={s.age_max ?? 60}
              onChange={(e) => set({ age_max: Number(e.target.value) })}
            />
          </div>
        </Field>
        <Field label="Who manages this profile?">
          <NativeSelect
            value={s.managed_by ?? "self"}
            onChange={(v) => set({ managed_by: v })}
            options={MANAGED_BY}
          />
        </Field>
      </div>
    </>
  );
}

function BasicsStep({ s, set }: { s: WizardState; set: (p: any) => void }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Display name" htmlFor="dn">
          <Input
            id="dn"
            value={s.display_name ?? ""}
            onChange={(e) => set({ display_name: e.target.value })}
          />
        </Field>
        <Field label="Full name" htmlFor="fn" optional>
          <Input
            id="fn"
            value={s.full_name ?? ""}
            onChange={(e) => set({ full_name: e.target.value })}
          />
        </Field>
      </div>

      <Field label="Date of birth" description="You must be 18 or older.">
        <Input
          type="date"
          value={s.date_of_birth ?? ""}
          onChange={(e) => set({ date_of_birth: e.target.value })}
        />
      </Field>

      <Field label="Bio">
        <Textarea
          value={s.bio ?? ""}
          onChange={(e) => set({ bio: e.target.value })}
          placeholder="A few honest lines about you…"
          rows={4}
        />
        <BioAssist state={s} onUse={(bio) => set({ bio })} />
      </Field>

      <Field label="Interests" description="Press Enter to add each tag.">
        <TagInput
          values={s.interests ?? []}
          onChange={(v) => set({ interests: v })}
          placeholder="trekking, cooking, indie music…"
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="City">
          <Input
            value={s.city ?? ""}
            onChange={(e) => set({ city: e.target.value })}
            placeholder="e.g. Pune"
          />
        </Field>
        <Field label="City tier" optional>
          <NativeSelect
            value={s.city_tier}
            onChange={(v) => set({ city_tier: v })}
            options={CITY_TIERS}
          />
        </Field>
        <Field label="Profession" optional>
          <Input
            value={s.profession ?? ""}
            onChange={(e) => set({ profession: e.target.value })}
          />
        </Field>
        <Field label="Education" optional>
          <Input
            value={s.education ?? ""}
            onChange={(e) => set({ education: e.target.value })}
          />
        </Field>
        <Field
          label="Company / college"
          optional
          description="Private — never shown. Only used if you hide yourself from colleagues."
        >
          <Input
            value={s.workplace ?? ""}
            onChange={(e) => set({ workplace: e.target.value })}
          />
        </Field>
        <Field label="Mother tongue" optional>
          <Input
            value={s.mother_tongue ?? ""}
            onChange={(e) => set({ mother_tongue: e.target.value })}
          />
        </Field>
        <Field label="Diet" optional>
          <NativeSelect
            value={s.diet}
            onChange={(v) => set({ diet: v })}
            options={DIETS}
          />
        </Field>
        <Field label="Religion" optional>
          <Input
            value={s.religion ?? ""}
            onChange={(e) => set({ religion: e.target.value })}
          />
        </Field>
        <Field label="Community" optional>
          <Input
            value={s.community ?? ""}
            onChange={(e) => set({ community: e.target.value })}
          />
        </Field>
        <Field label="Height (cm)" optional>
          <Input
            type="number"
            value={s.height_cm ?? ""}
            onChange={(e) =>
              set({ height_cm: e.target.value ? Number(e.target.value) : null })
            }
          />
        </Field>
        <Field label="Willing to relocate?" optional>
          <NativeSelect
            value={s.relocation_willingness}
            onChange={(v) => set({ relocation_willingness: v })}
            options={RELOCATION}
          />
        </Field>
      </div>
    </>
  );
}

function PhotosStep({ userId }: { userId: string }) {
  return (
    <Field
      label="Photos"
      description="Add up to 6. You can blur them until a mutual match in the privacy step."
    >
      <PhotoUploader userId={userId} />
    </Field>
  );
}

function AboutStep({
  s,
  setQ,
  set,
}: {
  s: WizardState;
  setQ: (section: string, p: Record<string, any>) => void;
  set: (p: any) => void;
}) {
  const big5 = s.q_personality?.big5 ?? {};
  const values: string[] = s.q_personality?.values ?? [];
  const fin = s.q_financial ?? {};
  const wed = s.q_wedding ?? {};
  return (
    <>
      <div className="space-y-4">
        <p className="text-sm font-medium">A quick personality snapshot</p>
        {BIG_FIVE.map((t) => (
          <Field key={t.key} label={t.label}>
            <ScaleInput
              value={big5[t.key] ?? null}
              onChange={(v) => setQ("q_personality", { big5: { ...big5, [t.key]: v } })}
            />
          </Field>
        ))}
      </div>

      <Field label="What matters most to you?" description="Pick a few.">
        <MultiChips
          values={values}
          onChange={(v) => setQ("q_personality", { values: v })}
          options={LIFE_VALUES}
        />
      </Field>

      <div className="h-px bg-border" />

      <Field label="Are you more of a saver or a spender?">
        <ScaleInput
          value={fin.spender_saver ?? null}
          onChange={(v) => setQ("q_financial", { spender_saver: v })}
          lowLabel="Saver"
          highLabel="Spender"
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Wedding budget preference">
          <NativeSelect
            value={fin.wedding_budget ?? null}
            onChange={(v) => setQ("q_financial", { wedding_budget: v })}
            options={WEDDING_BUDGET}
          />
        </Field>
        <Field label="Who pays for dates?">
          <NativeSelect
            value={fin.who_pays_dates ?? null}
            onChange={(v) => setQ("q_financial", { who_pays_dates: v })}
            options={WHO_PAYS_DATES}
          />
        </Field>
      </div>

      <Field label="Wedding style">
        <ChoiceChips
          value={wed.style ?? null}
          onChange={(v) => setQ("q_wedding", { style: v })}
          options={WEDDING_STYLES}
        />
      </Field>

      <Toggle
        checked={!!s.no_dowry_pledge}
        onChange={(v) => set({ no_dowry_pledge: v })}
        label='Take the "No dowry" pledge'
        description="Shows a badge on your profile. Dowry is illegal in India (Dowry Prohibition Act, 1961)."
      />
    </>
  );
}

function ConflictStep({
  s,
  setQ,
}: {
  s: WizardState;
  setQ: (section: string, p: Record<string, any>) => void;
}) {
  const answers = s.q_conflict ?? {};
  return (
    <>
      <p className="text-sm text-muted-foreground">
        There are no right answers — this just helps us match communication styles.
      </p>
      {CONFLICT_SCENARIOS.map((sc) => (
        <Field key={sc.id} label={sc.prompt}>
          <div className="flex flex-col gap-2">
            {sc.options.map((o) => {
              const active = answers[sc.id] === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setQ("q_conflict", { [sc.id]: o.value })}
                  className={
                    "rounded-lg border px-3 py-2 text-left text-sm transition-colors " +
                    (active
                      ? "border-primary bg-primary/10"
                      : "border-input hover:bg-accent")
                  }
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </Field>
      ))}
    </>
  );
}

function BlueprintStep({ s, set }: { s: WizardState; set: (p: any) => void }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Your expectations after marriage. We highlight alignments and mismatches
        before you match — nothing is judged as right or wrong.
      </p>
      <Field label="Career after marriage">
        <ChoiceChips value={s.bp_career} onChange={(v) => set({ bp_career: v })} options={BP_CAREER} />
      </Field>
      <Field label="Living arrangement">
        <ChoiceChips value={s.bp_living} onChange={(v) => set({ bp_living: v })} options={BP_LIVING} />
      </Field>
      <Field label="Household chores">
        <ChoiceChips value={s.bp_chores} onChange={(v) => set({ bp_chores: v })} options={BP_CHORES} />
      </Field>
      <Field label="Finances">
        <ChoiceChips value={s.bp_finances} onChange={(v) => set({ bp_finances: v })} options={BP_FINANCES} />
      </Field>
      <Field label="Relocation">
        <ChoiceChips value={s.bp_relocation} onChange={(v) => set({ bp_relocation: v })} options={RELOCATION} />
      </Field>
      <Field label="Surname change">
        <ChoiceChips value={s.bp_surname} onChange={(v) => set({ bp_surname: v })} options={BP_SURNAME} />
      </Field>
      <Field label="Caring for parents">
        <ChoiceChips value={s.bp_parents} onChange={(v) => set({ bp_parents: v })} options={BP_PARENTS} />
      </Field>
    </>
  );
}

function PrivacyStep({ s, set }: { s: WizardState; set: (p: any) => void }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        You&apos;re in control. Change any of these anytime from Settings.
      </p>
      <Toggle
        checked={s.is_discoverable ?? true}
        onChange={(v) => set({ is_discoverable: v })}
        label="Make my profile discoverable"
        description="Turn off to pause being shown to others."
      />
      <Toggle
        checked={!!s.discreet_mode}
        onChange={(v) => set({ discreet_mode: v })}
        label="Discreet mode"
        description="You'll only be shown to people you've liked first. You can still browse your daily matches."
      />
      <Toggle
        checked={!!s.photo_blur_until_match}
        onChange={(v) => set({ photo_blur_until_match: v })}
        label="Blur my photos until a mutual match"
        description="Others see a lock instead of your photos until you both like each other."
      />
      <Toggle
        checked={!!s.hide_from_city}
        onChange={(v) => set({ hide_from_city: v })}
        label="Hide me from people in my city"
      />
      <Toggle
        checked={!!s.hide_from_employer}
        onChange={(v) => set({ hide_from_employer: v })}
        label="Hide me from my company / college"
        description={
          s.workplace?.trim()
            ? `People who list “${s.workplace.trim()}” won't see you.`
            : "Add your company / college in Basics for this to work."
        }
      />
      <div className="h-px bg-border" />
      <Toggle
        checked={!!s.show_orientation_publicly}
        onChange={(v) => set({ show_orientation_publicly: v })}
        label="Show my orientation on my public profile"
        description="Off by default."
      />
      <Toggle
        checked={!!s.show_gender_history_publicly}
        onChange={(v) => set({ show_gender_history_publicly: v })}
        label="Show gender history on my public profile"
        description="Off by default."
      />
    </>
  );
}
