import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeCheck, Pencil } from "lucide-react";

import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { PhotoUploader } from "@/components/photo-uploader";
import { AccountActions } from "@/components/profile/account-actions";
import { PrivacySettings } from "@/components/profile/privacy-settings";
import { ProfileEditor } from "@/components/profile/profile-editor";
import { SelfieVerify } from "@/components/selfie-verify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ServiceUnavailableError, requireUser } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";
import {
  BP_CAREER,
  BP_CHORES,
  BP_FINANCES,
  BP_LIVING,
  BP_PARENTS,
  BP_SURNAME,
  GENDERS,
  INTENTS,
  KIDS,
  PRONOUNS,
  RELOCATION,
  TIMELINES,
  labelOf,
} from "@/lib/profile";

export const metadata = { title: "My profile — Jodify" };
export const dynamic = "force-dynamic";

function age(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
}

function Section({ id, title, description, children }: { id?: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-2xl border bg-card p-5 shadow-sm">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function ProfilePage() {
  const supabase = createClient();
  const user = await requireUser(supabase);

  const [{ data: p, error: profileError }, { data: bp }, { data: idn }, { data: qa }, { data: photo }, { data: ver }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("blueprint").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("identity").select("show_orientation_publicly, show_gender_history_publicly").eq("user_id", user.id).maybeSingle(),
    supabase.from("questionnaire_answers").select("answers").eq("user_id", user.id).eq("section", "personality_values").maybeSingle(),
    supabase.from("photos").select("storage_path").eq("user_id", user.id).order("is_primary", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("verifications").select("status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // An outage must never look like "not onboarded".
  if (profileError) throw new ServiceUnavailableError();
  if (!p?.onboarding_completed) redirect("/onboarding");

  let avatar: string | null = null;
  if (photo?.storage_path) {
    const { data } = await supabase.storage.from("photos").createSignedUrl(photo.storage_path, 3600);
    avatar = data?.signedUrl ?? null;
  }

  const bpItems = [
    ["Career", labelOf(BP_CAREER, bp?.career_after_marriage)],
    ["Living", labelOf(BP_LIVING, bp?.living_arrangement)],
    ["Chores", labelOf(BP_CHORES, bp?.chores_split)],
    ["Finances", labelOf(BP_FINANCES, bp?.finances)],
    ["Relocation", labelOf(RELOCATION, bp?.relocation)],
    ["Surname", labelOf(BP_SURNAME, bp?.surname_change)],
    ["Parents", labelOf(BP_PARENTS, bp?.caring_for_parents)],
  ].filter(([, v]) => v) as [string, string][];

  const a = age(p.date_of_birth);
  const pronoun = p.pronouns === "custom" ? p.pronouns_custom : labelOf(PRONOUNS, p.pronouns);
  const verified = ver?.status === "verified";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
      <PageHeader
        title="My profile"
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/onboarding">
              <Pencil className="h-4 w-4" /> Edit all answers
            </Link>
          </Button>
        }
      />

      <div className="flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-sm">
        <Avatar name={p.display_name} url={avatar} size={88} />
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {p.display_name ?? "—"}
            {a != null && <span className="font-normal text-muted-foreground">{a}</span>}
            {verified && <BadgeCheck className="h-5 w-5 text-sky-500" aria-label="Verified" />}
          </h2>
          <p className="text-sm text-muted-foreground">
            {[labelOf(GENDERS, p.gender), pronoun, p.city, p.profession].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {[labelOf(INTENTS, p.relationship_intent), labelOf(TIMELINES, p.marriage_timeline), labelOf(KIDS, p.kids)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {p.no_dowry_pledge && <Badge variant="success">No-dowry pledge</Badge>}
            {!p.is_discoverable && <Badge variant="outline">Discovery paused</Badge>}
            {p.discreet_mode && <Badge variant="outline">Discreet</Badge>}
          </div>
        </div>
      </div>

      <Section title="Photos" description="Up to 6. Your first ★ photo is what people see first.">
        <PhotoUploader userId={user.id} />
      </Section>

      <Section title="About you" description="A specific, warm bio gets far more replies than a generic one.">
        <ProfileEditor
          userId={user.id}
          initial={{
            display_name: p.display_name,
            bio: p.bio,
            interests: p.interests ?? [],
            city: p.city,
            profession: p.profession,
            relationship_intent: p.relationship_intent,
            values: ((qa?.answers as any)?.values as string[]) ?? [],
          }}
        />
      </Section>

      <Section id="verify" title="Verification" description="A blue tick helps people trust that you're real.">
        <SelfieVerify userId={user.id} status={(ver?.status as any) ?? null} />
      </Section>

      {bpItems.length > 0 && (
        <Section title="Life Blueprint" description="How you picture life after marriage — compared with every match.">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            {bpItems.map(([k, v]) => (
              <div key={k}>
                <span className="text-muted-foreground">{k}: </span>
                {v}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Privacy" description="Changes save instantly.">
        <PrivacySettings
          userId={user.id}
          hasWorkplace={!!p.workplace}
          initial={{
            is_discoverable: p.is_discoverable ?? true,
            discreet_mode: !!p.discreet_mode,
            photo_blur_until_match: !!p.photo_blur_until_match,
            hide_from_city: !!p.hide_from_city,
            hide_from_employer: !!p.hide_from_employer,
            show_orientation_publicly: !!idn?.show_orientation_publicly,
            show_gender_history_publicly: !!idn?.show_gender_history_publicly,
          }}
        />
      </Section>

      <Section title="Your data" description="Download a copy of everything, or delete your account for good.">
        <AccountActions />
      </Section>
    </div>
  );
}
