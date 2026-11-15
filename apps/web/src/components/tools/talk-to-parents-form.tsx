"use client";

import { Heart, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/form/controls";

const TOPICS = [
  { value: "later_timeline", label: "Wanting to marry later" },
  { value: "intercaste", label: "An inter-caste relationship" },
  { value: "interfaith", label: "An inter-faith relationship" },
  { value: "childfree", label: "Not wanting children" },
  { value: "lgbtq", label: "Coming out / LGBTQ+ relationship" },
];
const LANGS = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
];

export function TalkToParentsForm() {
  const [topic, setTopic] = useState("later_timeline");
  const [language, setLanguage] = useState("en");
  const [context, setContext] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/talk-to-parents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, language, context }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResult(data);
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium">What&apos;s the conversation about?</label>
          <NativeSelect value={topic} onChange={setTopic} options={TOPICS} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Language</label>
          <NativeSelect value={language} onChange={setLanguage} options={LANGS} />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">
          Anything specific? <span className="text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder="e.g. my parents are worried about what relatives will say…"
          rows={3}
        />
      </div>

      <Button onClick={run} disabled={loading}>
        <Heart className="h-4 w-4" />
        {loading ? "Thinking…" : "Get talking points"}
      </Button>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {result && (
        <div className="space-y-4 rounded-xl border bg-card p-5">
          {result.safety_note && (
            <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{result.safety_note}</span>
            </div>
          )}

          {result.content ? (
            <p className="whitespace-pre-wrap text-sm">{result.content}</p>
          ) : (
            <>
              <div>
                <p className="mb-1 font-medium">Talking points</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {(result.talking_points ?? []).map((p: string, i: number) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1 font-medium">Tips</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {(result.tips ?? []).map((t: string, i: number) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            </>
          )}

          <p className="text-xs text-muted-foreground">
            Supportive guidance, not professional or legal advice.
          </p>
        </div>
      )}
    </div>
  );
}
