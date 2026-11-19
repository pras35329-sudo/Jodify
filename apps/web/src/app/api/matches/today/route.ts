import { NextResponse } from "next/server";

import { getCards, getPhotos } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mlFetch } from "@/lib/ml";

// Reads the auth session + live data; must never be statically cached.
export const dynamic = "force-dynamic";


/**
 * Today's curated matches (max 5). The ML service ranks + explains; we then
 * attach the *safe* public card (profile_cards view) and photos the viewer is
 * allowed to see (blur-until-match enforced server-side).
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

  let cards: any[] = [];
  try {
    const res = await mlFetch(`/daily-matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: user.id, limit: 5 }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ matches: [], ml_available: false, reason: `ml_${res.status}` });
    }
    cards = (await res.json()).matches ?? [];
  } catch {
    return NextResponse.json({ matches: [], ml_available: false, reason: "ml_unreachable" });
  }

  supabase.rpc("touch_activity").then(() => undefined);

  if (cards.length === 0) {
    return NextResponse.json({ matches: [], ml_available: true });
  }

  const ids = cards.map((c) => c.candidate_id);
  const [people, photos, likers] = await Promise.all([
    getCards(supabase, ids),
    getPhotos(supabase, ids, { all: true }),
    supabase.rpc("likes_received"),
  ]);
  const likedMe = new Set((likers.data ?? []).map((r: any) => r.user_id));

  const enriched = cards
    .map((c) => {
      const p = people.get(c.candidate_id);
      if (!p) return null;
      const ph = photos.get(c.candidate_id);
      return {
        ...c,
        liked_you: likedMe.has(c.candidate_id) || !!c.liked_you,
        profile: {
          ...p,
          photo_urls: ph?.urls ?? [],
          photo_blurred: ph?.blurred ?? false,
        },
      };
    })
    .filter(Boolean);

  return NextResponse.json({ matches: enriched, ml_available: true });
}
