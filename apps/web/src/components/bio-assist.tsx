"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * F17 — AI profile helper. Requests a suggested bio from the ML service and
 * shows it for the user to accept or ignore. NEVER writes to the profile itself;
 * the user must click "Use this" to copy it into the editable textarea.
 */
export function BioAssist({
  state,
  onUse,
}: {
  state: Record<string, any>;
  onUse: (bio: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [tips, setTips] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/profile/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: state.display_name ?? null,
          current_bio: state.bio ?? null,
          interests: state.interests ?? [],
          city: state.city ?? null,
          profession: state.profession ?? null,
          relationship_intent: state.relationship_intent ?? null,
          values: state.q_personality?.values ?? [],
        }),
      });
      if (!res.ok) throw new Error(`Assistant unavailable (${res.status}).`);
      const data = await res.json();
      setSuggestion(data.improved_bio);
      setTips(data.tips ?? []);
    } catch (e: any) {
      setError(e?.message ?? "Could not reach the assistant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-2">
      <Button type="button" variant="outline" size="sm" onClick={run} disabled={loading}>
        <Sparkles className="h-4 w-4" />
        {loading ? "Thinking…" : "Improve my bio with AI"}
      </Button>

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

      {suggestion && (
        <div className="mt-3 rounded-lg border bg-accent/40 p-3">
          <p className="text-sm">{suggestion}</p>
          {tips.length > 0 && (
            <ul className="mt-2 list-inside list-disc text-xs text-muted-foreground">
              {tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <Button type="button" size="sm" onClick={() => onUse(suggestion)}>
              Use this
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSuggestion(null)}
            >
              Dismiss
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            A suggestion only — edit it to sound like you. Nothing is posted
            automatically.
          </p>
        </div>
      )}
    </div>
  );
}
