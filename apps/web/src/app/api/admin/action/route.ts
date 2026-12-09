import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

// Supabase's documented "100 years" ban (auth.users.banned_until). Our temporary
// bans also use this and stay until the admin unblocks — there is no auto-expiry.
const BAN = "876000h";
const UNBAN = "none";

type Body = {
  action?: "revoke_verification" | "review_sanction" | "create_sanction";
  user_id?: string;
  sanction_id?: string;
  permanent?: boolean;
  reason?: string;
};

/**
 * Single entry point for admin actions. Role is checked here; the actual writes
 * run through SECURITY DEFINER RPCs (so is_admin() sees the admin's JWT and the
 * change is audited), and the auth-level ban/unban runs with the service role.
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
    return NextResponse.json({ error: "Admins only" }, { status: 403 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });
  const { action, user_id, sanction_id, permanent, reason } = (await req.json().catch(() => ({}))) as Body;

  try {
    if (action === "revoke_verification") {
      if (!user_id) return NextResponse.json({ error: "Missing user" }, { status: 400 });
      const { error } = await supabase.rpc("admin_revoke_verification", { p_user: user_id, p_reason: reason ?? "" });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === "create_sanction") {
      if (!user_id) return NextResponse.json({ error: "Missing user" }, { status: 400 });
      const { error } = await supabase.rpc("admin_create_sanction", {
        p_user: user_id,
        p_permanent: !!permanent,
        p_reason: reason ?? "",
      });
      if (error) throw error;
      await admin.auth.admin.updateUserById(user_id, { ban_duration: BAN });
      return NextResponse.json({ ok: true });
    }

    if (action === "review_sanction") {
      if (!sanction_id) return NextResponse.json({ error: "Missing sanction" }, { status: 400 });
      const { data: s } = await admin.from("user_sanctions").select("user_id").eq("id", sanction_id).single();
      const { error } = await supabase.rpc("admin_review_sanction", {
        p_sanction: sanction_id,
        p_permanent: !!permanent,
        p_note: reason ?? "",
      });
      if (error) throw error;
      // Permanent → stay banned; overturn → lift the auth-level ban.
      if (s?.user_id) {
        await admin.auth.admin.updateUserById(s.user_id, { ban_duration: permanent ? BAN : UNBAN });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Action failed" }, { status: 400 });
  }
}
