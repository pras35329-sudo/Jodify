import { redirect } from "next/navigation";

import { AdminQueue } from "@/components/admin/admin-queue";
import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Moderation — Jodify Admin" };
export const dynamic = "force-dynamic";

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
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="rounded-xl border bg-card p-8 text-center">
          <h1 className="text-lg font-semibold">Admins only</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This page is for moderators. Set a user&apos;s <code>role</code> to
            <code> admin</code> in Supabase to access it.
          </p>
        </div>
      </div>
    );
  }

  const { data: raw } = await supabase
    .from("moderation_queue")
    .select("id, target_type, target_id, user_id, label, score, status, created_at, payload")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(100);

  // Enrich with what a moderator needs to decide (service role: moderators
  // must see content RLS hides from everyone else).
  const items = await enrich(raw ?? []);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <PageHeader
        title="Moderation queue"
        subtitle="Auto-flagged messages and photos (toxicity, scam, dowry, NSFW) plus user reports awaiting review."
      />
      <AdminQueue initial={items} />
    </div>
  );
}

async function enrich(rows: any[]) {
  const admin = createAdminClient();
  if (!admin || rows.length === 0) return rows;

  const msgIds = rows.filter((r) => r.target_type === "message").map((r) => r.target_id);
  const photoIds = rows.filter((r) => r.target_type === "image").map((r) => r.target_id);
  const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));

  const [{ data: msgs }, { data: photos }, { data: people }] = await Promise.all([
    msgIds.length ? admin.from("messages").select("id, body").in("id", msgIds) : Promise.resolve({ data: [] as any[] }),
    photoIds.length ? admin.from("photos").select("id, storage_path").in("id", photoIds) : Promise.resolve({ data: [] as any[] }),
    userIds.length ? admin.from("profiles").select("id, display_name, is_discoverable").in("id", userIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const body = new Map((msgs ?? []).map((m: any) => [m.id, m.body]));
  const photoPath = new Map((photos ?? []).map((p: any) => [p.id, p.storage_path]));
  const person = new Map((people ?? []).map((p: any) => [p.id, p]));

  const paths = new Set<string>();
  for (const r of rows) {
    if (r.target_type === "image" && photoPath.get(r.target_id)) paths.add(photoPath.get(r.target_id)!);
    if (r.payload?.selfie_path) paths.add(r.payload.selfie_path);
    if (r.payload?.profile_path) paths.add(r.payload.profile_path);
  }
  const signed = new Map<string, string>();
  if (paths.size) {
    const { data } = await admin.storage.from("photos").createSignedUrls(Array.from(paths), 600);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  return rows.map((r) => ({
    ...r,
    message_body: r.target_type === "message" ? body.get(r.target_id) ?? "(message deleted)" : null,
    image_url: r.target_type === "image" ? signed.get(photoPath.get(r.target_id) ?? "") ?? null : null,
    selfie_url: r.payload?.selfie_path ? signed.get(r.payload.selfie_path) ?? null : null,
    profile_url: r.payload?.profile_path ? signed.get(r.payload.profile_path) ?? null : null,
    user_name: person.get(r.user_id)?.display_name ?? null,
    user_paused: person.get(r.user_id) ? !person.get(r.user_id)!.is_discoverable : false,
  }));
}
