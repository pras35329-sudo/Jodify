import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Admin decision on a manual identity-verification submission.
 * Body: { check_id, action: "approve" | "reject", reason? }.
 *
 * Approve -> sets the user's aadhaar_verified (unlocks chat/calls).
 * Reject  -> leaves them unverified, records the reason.
 * Either way the uploaded Aadhaar + selfie are deleted immediately.
 * The SECURITY DEFINER RPCs re-check is_admin() in the DB, and we check it here
 * too; the audit row is written by the RPC.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  // Admins only.
  const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const { check_id, action, reason } = await req.json().catch(() => ({}));
  if (!check_id || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  // Grab the file paths before the RPC clears them, then delete the documents.
  const { data: check } = await admin
    .from("aadhaar_checks")
    .select("doc_path, selfie_path")
    .eq("id", check_id)
    .maybeSingle();
  if (!check) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  const paths = [check.doc_path, check.selfie_path].filter(Boolean) as string[];
  if (paths.length) await admin.storage.from("aadhaar-uploads").remove(paths);

  // Run the decision as the signed-in admin so is_admin() passes inside the RPC.
  const { error } =
    action === "approve"
      ? await supabase.rpc("admin_approve_verification", { p_check: check_id })
      : await supabase.rpc("admin_reject_verification", { p_check: check_id, p_reason: reason ?? "" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
