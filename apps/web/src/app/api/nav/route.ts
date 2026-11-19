import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** Badge counts for the app shell (+ a cheap "last active" heartbeat). */
export async function GET() {
  const empty = { unread_chats: 0, likes_you: 0, todays_left: 0 };
  if (!isSupabaseConfigured) return NextResponse.json(empty);
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json(empty, { status: 401 });

  const [{ data }] = await Promise.all([
    supabase.rpc("nav_counts"),
    supabase.rpc("touch_activity"),
  ]);
  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ ...empty, ...(row ?? {}) });
}
