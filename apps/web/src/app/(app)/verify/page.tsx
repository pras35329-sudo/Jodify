import { redirect } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { AadhaarVerify } from "@/components/verify/aadhaar-verify";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Verify your identity — Jodify" };
export const dynamic = "force-dynamic";

export default async function VerifyPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, display_name, date_of_birth, aadhaar_verified")
    .eq("id", user.id)
    .single();

  const hasBasics = !!(profile?.full_name || profile?.display_name) && !!profile?.date_of_birth;

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <PageHeader
        title="Verify your identity"
        subtitle="A one-time Aadhaar check unlocks chatting and video calls. It keeps Jodify safe and adults-only."
      />
      <AadhaarVerify verified={!!profile?.aadhaar_verified} hasBasics={hasBasics} />
    </div>
  );
}
