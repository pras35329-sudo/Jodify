import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const DOC_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const SELFIE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_TRIES_PER_DAY = 5;
// Pending submissions are kept this long for the admin to review; a decision
// deletes the files immediately (see /api/admin/verify).
const REVIEW_WINDOW_DAYS = 7;

/**
 * Identity verification — submit for MANUAL admin review (replaces the old
 * automatic Aadhaar QR/face check).
 *
 * The browser sends the Aadhaar (image/PDF) and a selfie as multipart form data.
 * The server (service role) stores both privately and creates a `pending`
 * verification request. An admin then approves or rejects it on the admin
 * screen; approval sets `aadhaar_verified`, which unlocks chat + calls.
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

  // Profile name + DOB so the admin can match them against the Aadhaar.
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

  // Rate-limit: at most 5 submissions per day.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin
    .from("aadhaar_checks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_TRIES_PER_DAY) {
    return NextResponse.json(
      { error: "Too many submissions today. Please try again tomorrow." },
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
  if (!SELFIE_TYPES.has(selfie.type)) {
    return NextResponse.json({ error: "Selfie must be a JPG, PNG or WebP image." }, { status: 400 });
  }
  if (doc.size > MAX_BYTES || selfie.size > MAX_BYTES) {
    return NextResponse.json({ error: "Each file must be under 5 MB." }, { status: 400 });
  }

  const docBytes = Buffer.from(await doc.arrayBuffer());
  const selfieBytes = Buffer.from(await selfie.arrayBuffer());
  const docExt = doc.type === "application/pdf" ? "pdf" : doc.type.split("/")[1] || "jpg";
  const docPath = `${user.id}/${crypto.randomUUID()}.${docExt}`;
  const selfiePath = `${user.id}/${crypto.randomUUID()}.jpg`;

  // Replace any earlier still-pending submission (files + row) so the admin sees
  // only the latest one.
  const { data: stale } = await admin
    .from("aadhaar_checks")
    .select("id, doc_path, selfie_path")
    .eq("user_id", user.id)
    .eq("status", "pending");
  if (stale?.length) {
    const paths = stale.flatMap((s: any) => [s.doc_path, s.selfie_path]).filter(Boolean);
    if (paths.length) await admin.storage.from("aadhaar-uploads").remove(paths);
    await admin.from("aadhaar_checks").delete().in("id", stale.map((s: any) => s.id));
  }

  // Store privately (service role; users can never read this bucket).
  const up1 = await admin.storage.from("aadhaar-uploads").upload(docPath, docBytes, { contentType: doc.type });
  const up2 = await admin.storage.from("aadhaar-uploads").upload(selfiePath, selfieBytes, { contentType: "image/jpeg" });
  if (up1.error || up2.error) {
    return NextResponse.json({ error: "Could not store your files. Please try again." }, { status: 500 });
  }

  // Create the pending request for an admin to review.
  const purgeAt = new Date(Date.now() + REVIEW_WINDOW_DAYS * 24 * 3600 * 1000).toISOString();
  const { error } = await admin.from("aadhaar_checks").insert({
    user_id: user.id,
    status: "pending",
    doc_path: docPath,
    selfie_path: selfiePath,
    purge_at: purgeAt,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ status: "pending" });
}
