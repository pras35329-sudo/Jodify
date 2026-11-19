"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BioAssist } from "@/components/bio-assist";
import { TagInput } from "@/components/form/controls";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";

const BIO_MAX = 600;

/** Quick in-place edit of the parts people change most: bio + interests. */
export function ProfileEditor({
  userId,
  initial,
}: {
  userId: string;
  initial: {
    display_name: string | null;
    bio: string | null;
    interests: string[];
    city: string | null;
    profession: string | null;
    relationship_intent: string | null;
    values: string[];
  };
}) {
  const router = useRouter();
  const [bio, setBio] = useState(initial.bio ?? "");
  const [interests, setInterests] = useState<string[]>(initial.interests ?? []);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = bio !== (initial.bio ?? "") || interests.join("|") !== (initial.interests ?? []).join("|");

  async function save() {
    setSaving(true);
    setError(null);
    const { error } = await createClient()
      .from("profiles")
      .update({ bio: bio.trim() || null, interests })
      .eq("id", userId);
    if (error) {
      setSaving(false);
      return setError(error.message);
    }
    // Bio + interests feed the semantic embedding — recompute it.
    await fetch("/api/profile/embed", { method: "POST" }).catch(() => undefined);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor="bio" className="text-sm font-medium">
            Bio
          </label>
          <span className="text-xs text-muted-foreground tabular-nums">
            {bio.length}/{BIO_MAX}
          </span>
        </div>
        <Textarea
          id="bio"
          value={bio}
          maxLength={BIO_MAX}
          rows={4}
          onChange={(e) => setBio(e.target.value)}
          placeholder="What does a good weekend look like? What are you building towards?"
        />
        <BioAssist
          state={{ ...initial, bio, interests, q_personality: { values: initial.values } }}
          onUse={setBio}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Interests</p>
        <TagInput values={interests} onChange={setInterests} placeholder="e.g. trekking — press Enter" />
        <p className="text-xs text-muted-foreground">
          Specific interests (&ldquo;bouldering&rdquo;) count for more than common ones (&ldquo;music&rdquo;).
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <Check className="h-4 w-4" /> : null}
          {saving ? "Saving…" : saved ? "Saved" : "Save changes"}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
