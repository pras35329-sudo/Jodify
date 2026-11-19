import { NextResponse } from "next/server";

import { getCards, getPhotos } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Likes inbox:
 *  - likes_you: people who liked me and I haven't answered (liking back = match)
 *  - waiting:   people I liked who haven't answered yet (so likes never "vanish")
 */
export async function GET() {
  if (!isSupabaseConfigured) return NextResponse.json({ likes_you: [], waiting: [] });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: received }, { data: sent }, { data: matches }] = await Promise.all([
    supabase.rpc("likes_received"),
    supabase
      .from("interactions")
      .select("target_id, created_at")
      .eq("actor_id", user.id)
      .eq("type", "like")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("matches").select("user_a, user_b"),
  ]);

  const matched = new Set(
    (matches ?? []).map((m: any) => (m.user_a === user.id ? m.user_b : m.user_a)),
  );
  const likesYou = (received ?? []).slice(0, 30);
  const waiting = (sent ?? []).filter((r: any) => !matched.has(r.target_id));

  const ids = [...likesYou.map((r: any) => r.user_id), ...waiting.map((r: any) => r.target_id)];
  const [people, photos] = await Promise.all([getCards(supabase, ids), getPhotos(supabase, ids)]);

  const card = (id: string, at: string) => {
    const p = people.get(id);
    if (!p) return null;
    const ph = photos.get(id);
    return {
      id,
      at,
      display_name: p.display_name,
      age: p.age,
      city: p.city,
      profession: p.profession,
      is_demo: p.is_demo,
      is_verified: p.is_verified,
      photo_url: ph?.urls[0] ?? null,
      photo_blurred: ph?.blurred ?? false,
    };
  };

  return NextResponse.json({
    likes_you: likesYou.map((r: any) => card(r.user_id, r.liked_at)).filter(Boolean),
    waiting: waiting.map((r: any) => card(r.target_id, r.created_at)).filter(Boolean),
  });
}
