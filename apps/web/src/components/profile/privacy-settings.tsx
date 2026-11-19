"use client";

import { useState } from "react";

import { Toggle } from "@/components/form/controls";
import { createClient } from "@/lib/supabase/client";

type Settings = {
  is_discoverable: boolean;
  discreet_mode: boolean;
  photo_blur_until_match: boolean;
  hide_from_city: boolean;
  hide_from_employer: boolean;
  show_orientation_publicly: boolean;
  show_gender_history_publicly: boolean;
};

const PROFILE_KEYS = [
  "is_discoverable",
  "discreet_mode",
  "photo_blur_until_match",
  "hide_from_city",
  "hide_from_employer",
] as const;

/** Privacy controls that save instantly (no need to redo onboarding). */
export function PrivacySettings({
  userId,
  initial,
  hasWorkplace,
}: {
  userId: string;
  initial: Settings;
  hasWorkplace: boolean;
}) {
  const [s, setS] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);

  async function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    const prev = s;
    setS({ ...s, [key]: value });
    setStatus("Saving…");
    const supabase = createClient();
    const { error } = (PROFILE_KEYS as readonly string[]).includes(key)
      ? await supabase.from("profiles").update({ [key]: value }).eq("id", userId)
      : await supabase.from("identity").upsert({ user_id: userId, [key]: value }, { onConflict: "user_id" });
    if (error) {
      setS(prev);
      setStatus(error.message);
    } else {
      setStatus("Saved");
      setTimeout(() => setStatus(null), 1500);
    }
  }

  return (
    <div className="space-y-2.5">
      <Toggle
        checked={s.is_discoverable}
        onChange={(v) => update("is_discoverable", v)}
        label="Show me in discovery"
        description={
          s.is_discoverable
            ? "On — you appear in other people's daily matches."
            : "Paused — nobody new sees you. Existing chats continue."
        }
      />
      <Toggle
        checked={s.discreet_mode}
        onChange={(v) => update("discreet_mode", v)}
        label="Discreet mode"
        description="Only people you've liked first can see you."
      />
      <Toggle
        checked={s.photo_blur_until_match}
        onChange={(v) => update("photo_blur_until_match", v)}
        label="Blur my photos until a mutual match"
      />
      <Toggle
        checked={s.hide_from_city}
        onChange={(v) => update("hide_from_city", v)}
        label="Hide me from people in my city"
      />
      <Toggle
        checked={s.hide_from_employer}
        onChange={(v) => update("hide_from_employer", v)}
        label="Hide me from my company / college"
        description={hasWorkplace ? undefined : "Add your company / college under “Edit all answers” for this to work."}
      />
      <Toggle
        checked={s.show_orientation_publicly}
        onChange={(v) => update("show_orientation_publicly", v)}
        label="Show my orientation on my card"
      />
      <Toggle
        checked={s.show_gender_history_publicly}
        onChange={(v) => update("show_gender_history_publicly", v)}
        label="Show my gender history on my card"
        description="Off by default — trans women appear as women and trans men as men unless you choose otherwise."
      />
      {status && <p className="text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
