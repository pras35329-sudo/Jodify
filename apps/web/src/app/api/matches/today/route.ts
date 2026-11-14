import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

// Reads the auth session + live data; must never be statically cached.
export const dynamic = "force-dynamic";

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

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
 * Today's curated matches (max 5). Asks the ML service for ranked, explained
 * candidates, then enriches them with public profile fields + a signed photo.
 */
export async function GET() {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ matches: [], ml_available: false, reason: "supabase" });
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // 1) Ranked + explained candidates from the ML pipeline.
  let cards: any[] = [];
  try {
    const res = await fetch(`${ML_URL}/daily-matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id, limit: 5 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      return NextResponse.json({ matches: [], ml_available: false, reason: `ml_${res.status}` });
    }
    cards = (await res.json()).matches ?? [];
  } catch {
    return NextResponse.json({ matches: [], ml_available: false, reason: "ml_unreachable" });
  }

  if (cards.length === 0) {
    return NextResponse.json({ matches: [], ml_available: true });
  }

  // 2) Enrich with public profile data + a primary photo (signed URL).
  const ids = cards.map((c) => c.candidate_id);
  const { data: profiles } = await supabase
    .from("profiles")
    .select(
      "id, display_name, date_of_birth, city, gender, profession, interests, bio, no_dowry_pledge",
    )
    .in("id", ids);
  const { data: photos } = await supabase
    .from("photos")
    .select("user_id, storage_path, is_primary")
    .in("user_id", ids);

  const photoByUser = new Map<string, string>();
  for (const ph of photos ?? []) {
    if (!photoByUser.has(ph.user_id) || ph.is_primary) {
      const { data } = await supabase.storage
        .from("photos")
        .createSignedUrl(ph.storage_path, 3600);
      if (data?.signedUrl) photoByUser.set(ph.user_id, data.signedUrl);
    }
  }
  const profById = new Map((profiles ?? []).map((p) => [p.id, p]));

  const enriched = cards
    .map((c) => {
      const p = profById.get(c.candidate_id);
      if (!p) return null;
      return {
        ...c,
        profile: {
          display_name: p.display_name,
          age: ageOf(p.date_of_birth),
          city: p.city,
          gender: p.gender,
          profession: p.profession,
          interests: p.interests ?? [],
          bio: p.bio,
          no_dowry_pledge: p.no_dowry_pledge,
          photo_url: photoByUser.get(c.candidate_id) ?? null,
        },
      };
    })
    .filter(Boolean);

  return NextResponse.json({ matches: enriched, ml_available: true });
}
