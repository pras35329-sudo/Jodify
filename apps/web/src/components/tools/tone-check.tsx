"use client";

import { HeartHandshake, Loader2, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const HORSEMAN_LABEL: Record<string, string> = {
  criticism: "Criticism",
  contempt: "Contempt",
  defensiveness: "Defensiveness",
  stonewalling: "Stonewalling",
};

export type ToneResult = {
  flags: string[];
  gentle: boolean;
  antidotes: { horseman: string; name: string; tip: string }[];
  suggestion: string | null;
};

export async function checkTone(text: string): Promise<ToneResult> {
  const r = await fetch("/api/coach/tone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "Coach unavailable");
  return d;
}

/** Result card: flagged patterns, the research antidote, and a gentler version. */
export function ToneResultCard({
  result,
  onUse,
  onDismiss,
}: {
  result: ToneResult;
  onUse?: (text: string) => void;
  onDismiss?: () => void;
}) {
  if (result.gentle) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm animate-pop-in">
        <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>That reads as a gentle start-up — clear about how you feel without blaming. 👍</span>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="ml-auto text-xs text-muted-foreground">
            OK
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm animate-pop-in">
      <div className="flex flex-wrap items-center gap-1.5">
        <ShieldAlert className="h-4 w-4 text-amber-600" />
        <span className="font-semibold">This might land harder than you mean:</span>
        {result.flags.map((f) => (
          <Badge key={f} variant="warning">
            {HORSEMAN_LABEL[f] ?? f}
          </Badge>
        ))}
      </div>
      {result.antidotes.slice(0, 2).map((a) => (
        <p key={a.horseman} className="text-muted-foreground">
          <span className="font-medium text-foreground">Try {a.name.toLowerCase()}: </span>
          {a.tip}
        </p>
      ))}
      {result.suggestion && (
        <div className="rounded-lg bg-card p-2.5">
          <p className="text-xs font-semibold text-muted-foreground">A gentler way to say it</p>
          <p className="mt-0.5">{result.suggestion}</p>
        </div>
      )}
      <div className="flex gap-2">
        {result.suggestion && onUse && (
          <Button size="sm" onClick={() => onUse(result.suggestion!)}>
            Use this
          </Button>
        )}
        {onDismiss && (
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Keep mine
          </Button>
        )}
      </div>
    </div>
  );
}

/** Standalone practice tool. */
export function ToneCoach() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ToneResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setRes(await checkTone(text));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setRes(null);
        }}
        rows={4}
        placeholder="e.g. You never call when you say you will. Whatever."
        maxLength={2000}
      />
      <div className="flex flex-wrap gap-2">
        <Button onClick={run} disabled={busy || !text.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Check my message
        </Button>
        {[
          "You never help with anything at home.",
          "Fine. Whatever.",
          "It's not my fault, you started it.",
          "I felt hurt when the plan changed. Can we talk tonight?",
        ].map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setText(ex);
              setRes(null);
            }}
            className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-accent"
          >
            {ex}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {res && <ToneResultCard result={res} onUse={(t) => setText(t)} />}
    </div>
  );
}
