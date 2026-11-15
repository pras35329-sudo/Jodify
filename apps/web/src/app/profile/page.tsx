import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeCheck, HeartHandshake, Pencil } from "lucide-react";

import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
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
  RELOCATION,
  TIMELINES,
  labelOf,
} from "@/lib/profile";

export const metadata = { title: "My profile — Jodify" };

function age(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
}

export default async function ProfilePage() {
  if (!isSupabaseConfigured) redirect("/login");

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: p }, { data: bp }, { data: photos }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("blueprint").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("photos")
      .select("storage_path, is_primary, position")
      .eq("user_id", user.id)
      .order("position"),
  ]);

  const { data: verified } = await supabase
    .from("verifications")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "verified")
    .limit(1)
    .maybeSingle();

  const signed = await Promise.all(
    (photos ?? []).map(async (ph) => {
      const { data } = await supabase.storage
        .from("photos")
        .createSignedUrl(ph.storage_path, 3600);
      return { ...ph, url: data?.signedUrl };
    }),
  );
  const primary = signed.find((x) => x.is_primary) ?? signed[0];

  if (!p?.onboarding_completed) {
    return (
      <Shell>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Let&apos;s finish your profile</CardTitle>
            <CardDescription>
              Complete onboarding so we can find good, explainable matches for you.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button asChild>
              <Link href="/onboarding">Continue onboarding</Link>
            </Button>
            <SignOutButton />
          </CardContent>
        </Card>
      </Shell>
    );
  }

  const bpItems = [
    ["Career", labelOf(BP_CAREER, bp?.career_after_marriage)],
    ["Living", labelOf(BP_LIVING, bp?.living_arrangement)],
    ["Chores", labelOf(BP_CHORES, bp?.chores_split)],
    ["Finances", labelOf(BP_FINANCES, bp?.finances)],
    ["Relocation", labelOf(RELOCATION, bp?.relocation)],
    ["Surname", labelOf(BP_SURNAME, bp?.surname_change)],
    ["Parents", labelOf(BP_PARENTS, bp?.caring_for_parents)],
  ].filter(([, v]) => v);

  const a = age(p.date_of_birth);

  return (
    <Shell>
      <div className="w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">My profile</h1>
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link href="/matches">Today&apos;s matches</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/onboarding">
                <Pencil className="h-4 w-4" /> Edit
              </Link>
            </Button>
            <SignOutButton />
          </div>
        </div>

        <Card>
          <CardContent className="flex gap-4 p-6">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-secondary">
              {primary?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={primary.url} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <HeartHandshake className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold">
                  {p.display_name ?? "—"}
                  {a != null && (
                    <span className="ml-2 font-normal text-muted-foreground">{a}</span>
                  )}
                </h2>
                {verified && (
                  <Badge variant="success">
                    <BadgeCheck className="mr-1 h-3.5 w-3.5" /> Verified
                  </Badge>
                )}
                {p.no_dowry_pledge && <Badge variant="success">No-dowry pledge</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">
                {[labelOf(GENDERS, p.gender), p.city, p.profession]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {[labelOf(INTENTS, p.relationship_intent), labelOf(TIMELINES, p.marriage_timeline), labelOf(KIDS, p.kids)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </CardContent>
        </Card>

        {p.bio && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">About</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">{p.bio}</CardContent>
          </Card>
        )}

        {p.interests?.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Interests</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {p.interests.map((t: string) => (
                <Badge key={t} variant="secondary">
                  {t}
                </Badge>
              ))}
            </CardContent>
          </Card>
        )}

        {bpItems.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Life Blueprint</CardTitle>
              <CardDescription>
                Used to show alignments and mismatches before you match.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-sm">
              {bpItems.map(([k, v]) => (
                <div key={k as string}>
                  <span className="text-muted-foreground">{k}: </span>
                  {v}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <BadgeCheck className="h-4 w-4" />
            {verified
              ? "Your selfie is verified."
              : "Selfie verification (DeepFace) grants a Verified badge — available via the ML service when the model is installed."}
          </CardContent>
        </Card>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh justify-center bg-secondary/20 p-4 py-10">
      {children}
    </main>
  );
}
