import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Permanently delete the caller's account (right to erasure — DPDP Act 2023).
 * Storage files are removed first; deleting the auth user then cascades to the
 * profile and every table that references it (answers, photos, likes, matches,
 * conversations, messages, check-ins …).
 */
export async function POST() {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server not configured" }, { status: 503 });

  // Remove every file under the user's folder (photos + verification selfies).
  for (const prefix of [user.id, `${user.id}/verify`]) {
    const { data: files } = await admin.storage.from("photos").list(prefix, { limit: 1000 });
    const paths = (files ?? []).filter((f: any) => f.id).map((f: any) => `${prefix}/${f.name}`);
    if (paths.length) await admin.storage.from("photos").remove(paths);
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
