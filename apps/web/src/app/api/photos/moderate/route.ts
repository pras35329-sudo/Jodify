import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

export const dynamic = "force-dynamic";


/**
 * NSFW check for a freshly uploaded photo (F13). Flagged photos are hidden
 * from everyone else (is_blurred) and queued for a moderator. Only the server
 * can set these flags (migration 0017 guards them from the owner).
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ checked: false });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { photo_id } = await req.json().catch(() => ({}));
  if (!photo_id) return NextResponse.json({ error: "Missing photo_id" }, { status: 400 });

  // RLS: only the owner's own photo comes back.
  const { data: photo } = await supabase
    .from("photos")
    .select("id, storage_path")
    .eq("id", photo_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ checked: false });

  const { data: blob } = await admin.storage.from("photos").download(photo.storage_path);
  if (!blob) return NextResponse.json({ checked: false });
  const image_base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");

  let result: any = null;
  try {
    const r = await mlFetch(`/moderate/image`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_base64 }),
      signal: AbortSignal.timeout(30000),
    });
    if (r.ok) result = await r.json();
  } catch {
    /* ML offline — photo stays unchecked */
  }
  if (!result?.available) return NextResponse.json({ checked: false });

  const nsfw = !!result.nsfw;
  await admin.from("photos").update({ nsfw_checked: true, is_blurred: nsfw }).eq("id", photo.id);
  if (nsfw) {
    await admin.from("moderation_queue").insert({
      target_type: "image",
      target_id: photo.id,
      user_id: user.id,
      label: "nsfw",
      score: result.score ?? null,
      payload: { storage_path: photo.storage_path, detections: result.detections ?? [] },
    });
  }
  return NextResponse.json({ checked: true, nsfw });
}
