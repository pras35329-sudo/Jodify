import Link from "next/link";
import { redirect } from "next/navigation";

import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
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

/**
 * Minimal authenticated gate for Phase 2. Full onboarding + profile land in
 * Phase 3. If Supabase isn't configured yet, we show a hint instead of crashing.
 */
export default async function AccountPage() {
  if (!isSupabaseConfigured) {
    return (
      <Shell>
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Supabase not configured</CardTitle>
            <CardDescription>
              Set the Supabase env vars in <code>apps/web/.env.local</code> to
              enable auth.
            </CardDescription>
          </CardHeader>
        </Card>
      </Shell>
    );
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Profile row is auto-created on signup by the handle_new_user trigger.
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, onboarding_completed")
    .eq("id", user.id)
    .single();

  return (
    <Shell>
      <Card className="w-full max-w-md">
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div className="space-y-1.5">
            <CardTitle>You&apos;re signed in</CardTitle>
            <CardDescription>{user.email}</CardDescription>
          </div>
          <ThemeToggle />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-secondary/30 p-4 text-sm">
            <p>
              <span className="text-muted-foreground">Display name: </span>
              {profile?.display_name ?? "—"}
            </p>
            <p>
              <span className="text-muted-foreground">Onboarding: </span>
              {profile?.onboarding_completed ? "complete" : "pending"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {profile?.onboarding_completed ? (
              <>
                <Button asChild>
                  <Link href="/matches">Today&apos;s matches</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/chats">Chats</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/profile">My profile</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/tools/talk-to-parents">Talk to parents</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/family">Family Mode</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/couple">Couple Mode</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/events">Meetups</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/research">Research Lab</Link>
                </Button>
              </>
            ) : (
              <Button asChild>
                <Link href="/onboarding">Complete onboarding</Link>
              </Button>
            )}
            <SignOutButton />
          </div>
        </CardContent>
      </Card>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-secondary/30 p-4">
      {children}
    </main>
  );
}
