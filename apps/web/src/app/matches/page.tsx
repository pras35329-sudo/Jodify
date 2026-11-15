import Link from "next/link";
import { redirect } from "next/navigation";

import { MatchesClient } from "@/components/matches/matches-client";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Today's matches — Jodify" };

export default async function MatchesPage() {
  if (!isSupabaseConfigured) redirect("/login");

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed")
    .eq("id", user.id)
    .single();

  if (!profile?.onboarding_completed) redirect("/onboarding");

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Today&apos;s matches</h1>
            <p className="text-sm text-muted-foreground">
              A small, curated set — each with a reason you matched.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/chats">Chats</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/profile">My profile</Link>
            </Button>
          </div>
        </div>
        <MatchesClient />
      </div>
    </main>
  );
}
