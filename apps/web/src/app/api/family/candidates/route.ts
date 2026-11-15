import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

function ageOf(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
}

/**
 * Candidates a guardian can suggest to a member they guide (F7).
 * Verifies the active guardian link (member's private matching runs via the
 * service role), then returns only public profile fields — never chats.
 */
export async function GET(req: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ candidates: [] });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const memberId = new URL(req.url).searchParams.get("member_id");
  if (!memberId) return NextResponse.json({ error: "Missing member_id" }, { status: 400 });

  // RLS returns the link only if the requester is the guardian.
  const { data: link } = await supabase
    .from("family_links")
    .select("id")
    .eq("guardian_id", user.id)
    .eq("member_id", memberId)
    .eq("status", "active")
    .maybeSingle();
  if (!link) return NextResponse.json({ error: "Not linked" }, { status: 403 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ candidates: [] });

  const rpc = await admin.rpc("match_candidates", { p_user: memberId, p_limit: 10 });
  const ids = (rpc.data ?? []).map((r: any) => r.candidate_id);
  if (ids.length === 0) return NextResponse.json({ candidates: [] });

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, display_name, city, profession, date_of_birth, interests")
    .in("id", ids);

  const candidates = (profiles ?? []).map((p: any) => ({
    id: p.id,
    display_name: p.display_name,
    city: p.city,
    profession: p.profession,
    age: ageOf(p.date_of_birth),
    interests: p.interests ?? [],
  }));
  return NextResponse.json({ candidates });
}
