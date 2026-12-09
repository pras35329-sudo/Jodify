import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** Signed-in area: auth gate + navigation shell shared by every app page. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const { user, profile } = await requireProfile<{
    display_name: string | null;
    role: string;
    onboarding_completed: boolean;
    aadhaar_verified: boolean;
  }>(supabase, "display_name, role, onboarding_completed, aadhaar_verified");

  const { data: photo } = await supabase
    .from("photos")
    .select("storage_path")
    .eq("user_id", user.id)
    .order("is_primary", { ascending: false })
    .limit(1)
    .maybeSingle();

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
        verified: !!profile?.aadhaar_verified,
      }}
    >
      {children}
    </AppShell>
  );
}
