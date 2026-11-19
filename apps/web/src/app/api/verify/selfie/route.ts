import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


async function toBase64(admin: any, path: string): Promise<string | null> {
  const { data } = await admin.storage.from("photos").download(path);
  return data ? Buffer.from(await data.arrayBuffer()).toString("base64") : null;
}

/**
 * Selfie verification (F13). The selfie is compared with the primary profile
 * photo by the ML service (DeepFace) when available; otherwise — or when the
 * model isn't confident — it goes to a moderator for a side-by-side review.
 * The "Verified" badge is only ever granted server-side.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { selfie_path } = await req.json().catch(() => ({}));
  if (typeof selfie_path !== "string" || !selfie_path.startsWith(`${user.id}/verify/`)) {
    return NextResponse.json({ error: "Invalid selfie" }, { status: 400 });
  }

  const { data: primary } = await supabase
    .from("photos")
    .select("storage_path")
    .eq("user_id", user.id)
    .order("is_primary", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!primary) {
    return NextResponse.json({ error: "Add a profile photo first — we compare your selfie with it." }, { status: 400 });
  }

  // Trigger forces status 'pending' for user inserts.
  const { data: ver, error } = await supabase
    .from("verifications")
    .insert({ user_id: user.id, kind: "selfie", selfie_path })
    .select("id")
    .single();
  if (error) {
    const msg = error.message.includes("verifications_one_pending")
      ? "You already have a verification under review."
      : error.message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ status: "pending" });

  let face: any = null;
  try {
    const [selfie, profile] = await Promise.all([
      toBase64(admin, selfie_path),
      toBase64(admin, primary.storage_path),
    ]);
    if (selfie && profile) {
      const r = await mlFetch(`/verify/face`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selfie_base64: selfie, profile_base64: profile }),
        signal: AbortSignal.timeout(60000),
      });
      if (r.ok) face = await r.json();
    }
  } catch {
    /* fall through to manual review */
  }

  if (face?.available && face.verified === true) {
    await admin
      .from("verifications")
      .update({ status: "verified", score: face.confidence ?? null, reviewed_at: new Date().toISOString() })
      .eq("id", ver.id);
    return NextResponse.json({ status: "verified" });
  }

  await admin.from("moderation_queue").insert({
    target_type: "profile",
    target_id: user.id,
    user_id: user.id,
    label: "other",
    payload: {
      source: "selfie_verification",
      verification_id: ver.id,
      selfie_path,
      profile_path: primary.storage_path,
      model: face?.available ? "deepface_unsure" : "manual",
    },
  });
  return NextResponse.json({ status: "pending" });
}
