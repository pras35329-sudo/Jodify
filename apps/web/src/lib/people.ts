import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * SERVER-ONLY helpers for showing *other* people.
 *
 * Raw `profiles` rows are owner-only (migration 0014). Anyone else is read
 * through the `profile_cards` view, which exposes safe fields and only for
 * people the viewer has a reason to see. Photos live in a private bucket, so we
 * sign URLs with the service role — but only after the database's
 * `profile_access()` says the viewer may see them (this is where
 * "blur photos until a mutual match" is enforced).
 */

export type PersonCard = {
  id: string;
  display_name: string | null;
  age: number | null;
  gender: string | null;
  gender_self_describe: string | null;
  orientation: string | null;
  pronouns: string | null;
  pronouns_custom: string | null;
  bio: string | null;
  interests: string[];
  city: string | null;
  profession: string | null;
  education: string | null;
  diet: string | null;
  height_cm: number | null;
  relationship_intent: string | null;
  marriage_timeline: string | null;
  kids: string | null;
  no_dowry_pledge: boolean;
  managed_by: string | null;
  is_demo: boolean;
  is_verified: boolean;
  last_active_at: string | null;
};

export type PhotoInfo = { urls: string[]; blurred: boolean };

const SIGN_TTL = 60 * 60;

export async function getCards(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, PersonCard>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return new Map();
  const { data } = await supabase.from("profile_cards").select("*").in("id", unique);
  return new Map((data ?? []).map((p: any) => [p.id, { ...p, interests: p.interests ?? [] }]));
}

/**
 * Signed photo URLs per person. `blurred` is true when the person has photos
 * the viewer isn't allowed to see yet (blur-until-match) — the UI shows a
 * placeholder and no URL is ever sent to the browser.
 */
export async function getPhotos(
  supabase: SupabaseClient,
  ids: string[],
  { all = false }: { all?: boolean } = {},
): Promise<Map<string, PhotoInfo>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, PhotoInfo>();
  if (unique.length === 0) return out;

  const { data: access } = await supabase.rpc("profile_access", { p_ids: unique });
  const visible = new Set<string>();
  const viewable = new Set<string>();
  for (const r of access ?? []) {
    if (r.can_view) viewable.add(r.user_id);
    if (r.photos_visible) visible.add(r.user_id);
  }

  const admin = createAdminClient();
  if (!admin || viewable.size === 0) return out;

  const { data: photos } = await admin
    .from("photos")
    .select("user_id, storage_path, is_primary, is_blurred, position")
    .in("user_id", Array.from(viewable))
    .order("is_primary", { ascending: false })
    .order("position", { ascending: true });

  const byUser = new Map<string, { path: string; nsfw: boolean }[]>();
  for (const ph of photos ?? []) {
    const list = byUser.get(ph.user_id) ?? [];
    list.push({ path: ph.storage_path, nsfw: ph.is_blurred });
    byUser.set(ph.user_id, list);
  }

  // Sign everything we're allowed to show in one round-trip.
  const toSign: { user: string; path: string }[] = [];
  for (const [user, list] of Array.from(byUser.entries())) {
    if (!visible.has(user)) continue;
    // Photos flagged by NSFW moderation are never shown to others.
    const safe = list.filter((p) => !p.nsfw);
    for (const p of all ? safe : safe.slice(0, 1)) toSign.push({ user, path: p.path });
  }
  const signed = new Map<string, string>();
  if (toSign.length) {
    const { data } = await admin.storage
      .from("photos")
      .createSignedUrls(toSign.map((t) => t.path), SIGN_TTL);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  for (const user of Array.from(viewable)) {
    const list = byUser.get(user) ?? [];
    const urls = toSign
      .filter((t) => t.user === user)
      .map((t) => signed.get(t.path))
      .filter(Boolean) as string[];
    out.set(user, { urls, blurred: list.length > 0 && !visible.has(user) });
  }
  return out;
}

/** "Active today" style label from a last-active timestamp. */
export function activityLabel(lastActive: string | null): string | null {
  if (!lastActive) return null;
  const hours = (Date.now() - new Date(lastActive).getTime()) / 36e5;
  if (hours < 1) return "Active now";
  if (hours < 24) return "Active today";
  if (hours < 24 * 7) return "Active this week";
  return null;
}
