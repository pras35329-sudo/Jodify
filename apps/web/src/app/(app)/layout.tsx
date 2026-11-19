import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** Signed-in area: auth gate + navigation shell shared by every app page. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: photo }] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, role, onboarding_completed")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("photos")
      .select("storage_path")
      .eq("user_id", user.id)
      .order("is_primary", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  let avatarUrl: string | null = null;
  if (photo?.storage_path) {
    const { data } = await supabase.storage.from("photos").createSignedUrl(photo.storage_path, 3600);
    avatarUrl = data?.signedUrl ?? null;
  }

  const name =
    profile?.display_name ??
    (user.user_metadata?.full_name as string | undefined) ??
    user.email?.split("@")[0] ??
    null;

  return (
    <AppShell
      user={{
        id: user.id,
        name,
        avatarUrl,
        isAdmin: profile?.role === "admin" || profile?.role === "moderator",
        onboarded: !!profile?.onboarding_completed,
      }}
    >
      {children}
    </AppShell>
  );
}
