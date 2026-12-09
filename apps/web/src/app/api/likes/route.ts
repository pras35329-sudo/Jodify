import { NextResponse } from "next/server";

import { mlFetch } from "@/lib/ml";
import { getCards, getPhotos } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Likes inbox.
 *  - received: people who liked me and I haven't answered — with the full,
 *    explainable match card so I can decide (Accept = like back → chat opens;
 *    Decline = pass, they're never told).
 *  - sent: people I liked who haven't answered yet.
 * Messaging only exists after BOTH say yes — enforced in the database
 * (conversations are created only by a mutual like).
 */
export async function GET() {
  if (!isSupabaseConfigured) return NextResponse.json({ received: [], sent: [] });
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: received, error: rErr }, { data: sent }, { data: matches }] = await Promise.all([
    supabase.rpc("likes_received"),
    supabase
      .from("interactions")
      .select("target_id, created_at")
      .eq("actor_id", user.id)
      .eq("type", "like")
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("matches").select("user_a, user_b"),
  ]);
  if (rErr) return NextResponse.json({ error: "Couldn't load your likes." }, { status: 502 });

  const matched = new Set((matches ?? []).map((m: any) => (m.user_a === user.id ? m.user_b : m.user_a)));
  const inbox = (received ?? []).slice(0, 40) as { user_id: string; liked_at: string }[];
  const waiting = (sent ?? []).filter((r: any) => !matched.has(r.target_id));

  const inboxIds = inbox.map((r) => r.user_id);
  const waitingIds = waiting.map((r: any) => r.target_id);

  // Explainable cards for the inbox (ML), best-effort.
  let mlCards: any[] = [];
  if (inboxIds.length) {
    try {
      const r = await mlFetch("/cards", {
        method: "POST",
        body: JSON.stringify({ user_id: user.id, candidate_ids: inboxIds }),
        signal: AbortSignal.timeout(30000),
      });
      if (r.ok) mlCards = (await r.json()).cards ?? [];
    } catch {
      /* ML offline — show profiles without scores */
    }
  }
  const cardById = new Map(mlCards.map((c) => [c.candidate_id, c]));

  const [people, photos] = await Promise.all([
    getCards(supabase, [...inboxIds, ...waitingIds]),
    getPhotos(supabase, [...inboxIds, ...waitingIds], { all: true }),
  ]);

  const receivedCards = inbox
    .map((r) => {
      const p = people.get(r.user_id);
      if (!p) return null;
      const ph = photos.get(r.user_id);
      const c = cardById.get(r.user_id);
      return {
        candidate_id: r.user_id,
        liked_at: r.liked_at,
        score: c?.score ?? null,
        explanation: c?.explanation ?? "They liked your profile.",
        worth_discussing: c?.worth_discussing ?? [],
        shap: c?.shap ?? [],
        components: c?.components,
        blueprint_comparison: c?.blueprint_comparison ?? [],
        liked_you: true,
        profile: { ...p, photo_urls: ph?.urls ?? [], photo_blurred: ph?.blurred ?? false },
      };
    })
    .filter(Boolean);

  const sentCards = waiting
    .map((r: any) => {
      const p = people.get(r.target_id);
      if (!p) return null;
      const ph = photos.get(r.target_id);
      return {
        id: r.target_id,
        at: r.created_at,
        display_name: p.display_name,
        age: p.age,
        city: p.city,
        profession: p.profession,
        is_demo: p.is_demo,
        is_verified: p.is_verified,
        photo_url: ph?.urls[0] ?? null,
        photo_blurred: ph?.blurred ?? false,
      };
    })
    .filter(Boolean);

  // Backwards-compatible keys for older clients.
  return NextResponse.json({
    received: receivedCards,
    sent: sentCards,
    likes_you: receivedCards,
    waiting: sentCards,
  });
}
