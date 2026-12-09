import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const DOC_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_TRIES_PER_DAY = 5;

// User-facing reason for each ML/DB fail code.
const REASONS: Record<string, string> = {
  bad_upload: "We couldn't read that file. Upload a JPG, PNG or PDF.",
  bad_qr: "We couldn't read the Aadhaar QR. Try a clearer photo, or upload the PDF.",
  signature: "This Aadhaar couldn't be verified as genuine. Use your original e-Aadhaar.",
  underage: "You must be 18 or older to use Jodify.",
  dob: "The date of birth on your Aadhaar doesn't match your profile.",
  name: "The name on your Aadhaar doesn't match your profile name.",
  liveness: "We couldn't detect a live face. Retake the selfie facing the camera.",
  face: "Your selfie doesn't match your Aadhaar photo. Retake it in good light.",
  reused: "This Aadhaar is already linked to another account.",
  banned: "This identity is not allowed on Jodify.",
};

/**
 * Automatic Aadhaar verification (Phase 17). Unlocks chat + video calls.
 *
 * The browser sends the Aadhaar (image/PDF) and a live selfie as multipart form
 * data. The server (service role) stores both privately for the admin's 24-hour
 * review window, then asks the ML service to read the Secure QR, verify UIDAI's
 * signature and match name/DOB/age/face. We add the one-account and blocklist
 * checks here. On success we set the verified flag and store only a one-way
 * fingerprint; the raw details are deleted within 24 hours by the ML purge job.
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

  // Profile name + DOB to match against the Aadhaar.
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, display_name, date_of_birth, aadhaar_verified")
    .eq("id", user.id)
    .single();
  if (profile?.aadhaar_verified) return NextResponse.json({ status: "verified" });
  const profileName = profile?.full_name || profile?.display_name || "";
  const profileDob = profile?.date_of_birth || "";
  if (!profileName || !profileDob) {
    return NextResponse.json(
      { error: "Add your full name and date of birth to your profile first." },
      { status: 400 },
    );
  }

  // Rate-limit: at most 5 attempts per day.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin
    .from("aadhaar_checks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_TRIES_PER_DAY) {
    return NextResponse.json(
      { error: "Too many attempts today. Please try again tomorrow." },
      { status: 429 },
    );
  }

  // Read the two uploaded files.
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
  }
  const doc = form.get("doc");
  const selfie = form.get("selfie");
  if (!(doc instanceof File) || !(selfie instanceof File)) {
    return NextResponse.json({ error: "Upload your Aadhaar and a selfie." }, { status: 400 });
  }
  if (!DOC_TYPES.has(doc.type)) {
    return NextResponse.json({ error: "Aadhaar must be a JPG, PNG or PDF." }, { status: 400 });
  }
  if (doc.size > MAX_BYTES || selfie.size > MAX_BYTES) {
    return NextResponse.json({ error: "Each file must be under 5 MB." }, { status: 400 });
  }

  const docBytes = Buffer.from(await doc.arrayBuffer());
  const selfieBytes = Buffer.from(await selfie.arrayBuffer());
  const docExt = doc.type === "application/pdf" ? "pdf" : doc.type.split("/")[1] || "jpg";
  const docPath = `${user.id}/${crypto.randomUUID()}.${docExt}`;
  const selfiePath = `${user.id}/${crypto.randomUUID()}.jpg`;

  // Store privately for the admin's 24-hour window (service role; no user read).
  await admin.storage.from("aadhaar-uploads").upload(docPath, docBytes, { contentType: doc.type });
  await admin.storage.from("aadhaar-uploads").upload(selfiePath, selfieBytes, { contentType: "image/jpeg" });

  // Ask the ML service to verify.
  let ml: any;
  try {
    const r = await mlFetch(`/verify/aadhaar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doc_base64: docBytes.toString("base64"),
        doc_mime: doc.type,
        selfie_base64: selfieBytes.toString("base64"),
        profile_name: profileName,
        profile_dob: profileDob,
        liveness_ok: true,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`ML ${r.status}`);
    ml = await r.json();
  } catch {
    return NextResponse.json(
      { error: "Verification service is unavailable. Please try again shortly." },
      { status: 503 },
    );
  }

  let status: "verified" | "rejected" = ml.status === "verified" ? "verified" : "rejected";
  let failReason: string | null = ml.fail_reason ?? null;
  const fp: string | null = ml.fingerprint ?? null;

  // One Aadhaar → one account, and block permanently-banned identities.
  if (status === "verified" && fp) {
    const { data: banned } = await admin
      .from("identity_blocklist")
      .select("fingerprint")
      .eq("fingerprint", fp)
      .maybeSingle();
    if (banned) {
      status = "rejected";
      failReason = "banned";
    } else {
      const { data: existing } = await admin
        .from("aadhaar_identities")
        .select("user_id")
        .eq("fingerprint", fp)
        .maybeSingle();
      if (existing && existing.user_id !== user.id) {
        status = "rejected";
        failReason = "reused";
      }
    }
  }

  // Record the attempt (sensitive fields purged after 24 h by the ML job).
  await admin.from("aadhaar_checks").insert({
    user_id: user.id,
    status,
    fail_reason: failReason,
    signature_valid: ml.checks?.signature_valid ?? null,
    name_score: ml.checks?.name_score ?? null,
    dob_match: ml.checks?.dob_match ?? null,
    face_distance: ml.checks?.face_distance ?? null,
    liveness_ok: ml.checks?.liveness_ok ?? null,
    extracted: ml.extracted ?? null,
    doc_path: docPath,
    selfie_path: selfiePath,
  });

  if (status === "verified" && fp) {
    await admin
      .from("profiles")
      .update({ aadhaar_verified: true, aadhaar_verified_at: new Date().toISOString() })
      .eq("id", user.id);
    await admin.from("aadhaar_identities").upsert({ fingerprint: fp, user_id: user.id });
    return NextResponse.json({ status: "verified" });
  }

  return NextResponse.json({
    status: "rejected",
    reason: failReason,
    message: ml.message ?? (failReason ? REASONS[failReason] : "Verification failed.") ,
  });
}
