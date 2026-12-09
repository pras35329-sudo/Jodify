import Link from "next/link";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ServiceUnavailableError, requireUser } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

import { OnboardingWizard, type WizardState } from "./onboarding-wizard";

export const metadata = { title: "Onboarding — Jodify" };

export default async function OnboardingPage() {
  if (!isSupabaseConfigured) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Supabase not configured</CardTitle>
            <CardDescription>
              Set the Supabase env vars in <code>apps/web/.env.local</code> to use
              onboarding.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const supabase = createClient();
  const user = await requireUser(supabase);

  // Load any existing answers so the wizard can be used to EDIT, not just create.
  const [profile, identity, preferences, blueprint, qa] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("identity").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("preferences").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("blueprint").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("questionnaire_answers")
      .select("section, answers")
      .eq("user_id", user.id),
  ]);

  // Never show a blank form because the database hiccuped.
  if (profile.error) throw new ServiceUnavailableError();
  const p = profile.data ?? {};
  const id = identity.data ?? {};
  const pref = preferences.data ?? {};
  const bp = blueprint.data ?? {};
  const qmap: Record<string, any> = {};
  for (const row of qa.data ?? []) qmap[row.section] = row.answers ?? {};

  // Google sign-in gives us a name — prefill it so people don't retype it.
  const meta = (user.user_metadata ?? {}) as Record<string, any>;
  const googleName: string | null = meta.full_name ?? meta.name ?? null;

  const initial: WizardState = {
    onboarding_completed: !!p.onboarding_completed,
    onboarding_step: p.onboarding_step ?? 0,
    // profile
    display_name: p.display_name ?? (googleName ? googleName.split(" ")[0] : null),
    full_name: p.full_name ?? googleName,
    workplace: p.workplace ?? null,
    date_of_birth: p.date_of_birth ?? null,
    bio: p.bio ?? null,
    interests: p.interests ?? [],
    gender: p.gender ?? null,
    gender_self_describe: p.gender_self_describe ?? null,
    pronouns: p.pronouns ?? null,
    pronouns_custom: p.pronouns_custom ?? null,
    relationship_intent: p.relationship_intent ?? null,
    marriage_timeline: p.marriage_timeline ?? null,
    kids: p.kids ?? null,
    managed_by: p.managed_by ?? "self",
    religion: p.religion ?? null,
    community: p.community ?? null,
    mother_tongue: p.mother_tongue ?? null,
    diet: p.diet ?? null,
    education: p.education ?? null,
    profession: p.profession ?? null,
    city: p.city ?? null,
    city_tier: p.city_tier ?? null,
    relocation_willingness: p.relocation_willingness ?? null,
    height_cm: p.height_cm ?? null,
    no_dowry_pledge: p.no_dowry_pledge ?? false,
    is_discoverable: p.is_discoverable ?? true,
    discreet_mode: p.discreet_mode ?? false,
    photo_blur_until_match: p.photo_blur_until_match ?? false,
    hide_from_city: p.hide_from_city ?? false,
    hide_from_employer: p.hide_from_employer ?? false,
    // identity
    orientation: id.orientation ?? null,
    orientation_self_describe: id.orientation_self_describe ?? null,
    gender_history: id.gender_history ?? null,
    show_orientation_publicly: id.show_orientation_publicly ?? false,
    show_gender_history_publicly: id.show_gender_history_publicly ?? false,
    // preferences
    interested_in: pref.interested_in ?? [],
    age_min: pref.age_min ?? 18,
    age_max: pref.age_max ?? 60,
    acceptable_intents: pref.acceptable_intents ?? [],
    // blueprint
    bp_career: bp.career_after_marriage ?? null,
    bp_living: bp.living_arrangement ?? null,
    bp_chores: bp.chores_split ?? null,
    bp_finances: bp.finances ?? null,
    bp_relocation: bp.relocation ?? null,
    bp_surname: bp.surname_change ?? null,
    bp_parents: bp.caring_for_parents ?? null,
    // questionnaires
    q_personality: qmap.personality_values ?? {},
    q_financial: qmap.financial ?? {},
    q_wedding: qmap.wedding ?? {},
    q_conflict: qmap.conflict ?? {},
  };

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <span className="font-display text-xl font-semibold tracking-tight">Jodify</span>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted-foreground sm:inline">
              {p.onboarding_completed ? "Editing answers for " : "Signed in as "}
              <span className="font-medium text-foreground">{user.email}</span>
            </span>
            <Link href="/account" className="text-muted-foreground hover:text-foreground">
              {p.onboarding_completed ? "Done" : "Save & exit"}
            </Link>
          </div>
        </div>
      </div>
      <OnboardingWizard userId={user.id} initial={initial} />
    </main>
  );
}
