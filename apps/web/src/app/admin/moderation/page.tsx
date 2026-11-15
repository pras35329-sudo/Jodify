import { redirect } from "next/navigation";

import { AdminQueue } from "@/components/admin/admin-queue";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Moderation — Jodify Admin" };

export default async function ModerationPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const isAdmin = profile?.role === "admin" || profile?.role === "moderator";
  if (!isAdmin) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="rounded-xl border bg-card p-8 text-center">
          <h1 className="text-lg font-semibold">Admins only</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This page is for moderators. Set a user&apos;s <code>role</code> to
            <code> admin</code> in Supabase to access it.
          </p>
        </div>
      </main>
    );
  }

  const { data: items } = await supabase
    .from("moderation_queue")
    .select("id, target_type, label, score, status, created_at, payload")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <h1 className="mb-1 text-2xl font-bold">Moderation queue</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Auto-flagged chat messages (toxicity, scam, dowry) awaiting review.
        </p>
        <AdminQueue initial={items ?? []} />
      </div>
    </main>
  );
}
