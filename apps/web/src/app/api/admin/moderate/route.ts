import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Action = "dismiss" | "remove_content" | "pause_user" | "approve_verification" | "reject_verification";

/**
 * Moderator actions on a queue item. The caller must be admin/moderator; the
 * action itself runs with the service role because moderators need to act on
 * rows that RLS (correctly) hides from everyone else, such as other people's messages.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin" && me?.role !== "moderator") {
    return NextResponse.json({ error: "Moderators only" }, { status: 403 });
  }

  const { item_id, action } = (await req.json().catch(() => ({}))) as { item_id?: string; action?: Action };
  const admin = createAdminClient();
  if (!item_id || !action || !admin) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const { data: item } = await admin.from("moderation_queue").select("*").eq("id", item_id).single();
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let status: "approved" | "rejected" = "rejected";
  switch (action) {
    case "dismiss":
      status = "approved";
      if (item.target_type === "image") {
        await admin.from("photos").update({ is_blurred: false, nsfw_checked: true }).eq("id", item.target_id);
      }
      break;
    case "remove_content":
      if (item.target_type === "message") await admin.from("messages").delete().eq("id", item.target_id);
      if (item.target_type === "image") {
        const { data: ph } = await admin.from("photos").select("storage_path").eq("id", item.target_id).maybeSingle();
        if (ph) await admin.storage.from("photos").remove([ph.storage_path]);
        await admin.from("photos").delete().eq("id", item.target_id);
      }
      break;
    case "pause_user":
      if (item.user_id) await admin.from("profiles").update({ is_discoverable: false }).eq("id", item.user_id);
      break;
    case "approve_verification":
    case "reject_verification": {
      const vid = item.payload?.verification_id;
      if (vid) {
        await admin
          .from("verifications")
          .update({
            status: action === "approve_verification" ? "verified" : "rejected",
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", vid);
      }
      status = action === "approve_verification" ? "approved" : "rejected";
      break;
    }
  }

  await admin
    .from("moderation_queue")
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: user.id })
    .eq("id", item_id);

  if (item.payload?.report_id) {
    await admin
      .from("reports")
      .update({
        status: action === "dismiss" ? "dismissed" : "actioned",
        resolved_at: new Date().toISOString(),
        resolved_by: user.id,
      })
      .eq("id", item.payload.report_id);
  }

  return NextResponse.json({ ok: true });
}
