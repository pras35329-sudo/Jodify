import { redirect } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { AadhaarVerify, type VerifyStatus } from "@/components/verify/aadhaar-verify";
import { createAdminClient } from "@/lib/supabase/admin";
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

  // Latest submission (aadhaar_checks is admin/service-role only, so read it
  // with the service role for this user).
  let status: VerifyStatus = profile?.aadhaar_verified ? "verified" : "none";
  let rejectReason: string | null = null;
  if (!profile?.aadhaar_verified) {
    const admin = createAdminClient();
    const { data: last } = admin
      ? await admin
          .from("aadhaar_checks")
          .select("status, fail_reason")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : { data: null };
    if (last?.status === "pending") status = "pending";
    else if (last?.status === "rejected") {
      status = "rejected";
      rejectReason = last.fail_reason ?? null;
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <PageHeader
        title="Verify your identity"
        subtitle="Upload your Aadhaar and a selfie. An admin reviews it, then chatting and video calls unlock. It keeps Jodify safe and adults-only."
      />
      <AadhaarVerify status={status} rejectReason={rejectReason} hasBasics={hasBasics} />
    </div>
  );
}
