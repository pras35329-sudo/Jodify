"use client";

import { Sparkles, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

type SimResult = {
  scenario: string;
  friction_points: { area: string; detail: string }[];
  strengths: { area: string; detail: string }[];
  discussion_questions: string[];
  disclaimer: string;
};

export function FutureTogether({ conversationId }: { conversationId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SimResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setOpen(true);
    if (data) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/simulate-future", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId }),
      });
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      setError("The simulator is unavailable right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={run} title="Future Together">
        <Sparkles className="h-4 w-4" />
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Sparkles className="h-5 w-5 text-primary" /> Future Together
              </h2>
              <button onClick={() => setOpen(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {loading && <p className="text-sm text-muted-foreground">Imagining a month together…</p>}
            {error && <p className="text-sm text-destructive">{error}</p>}

            {data && (
              <div className="space-y-4 text-sm">
                <p className="rounded-lg bg-accent/40 p-3">{data.scenario}</p>

                {data.strengths.length > 0 && (
                  <div>
                    <p className="mb-1 font-medium">Strengths</p>
                    <ul className="space-y-1">
                      {data.strengths.map((s, i) => (
                        <li key={i} className="flex gap-2">
                          <span aria-hidden>✅</span>
                          <span>
                            <span className="font-medium">{s.area}:</span>{" "}
                            <span className="text-muted-foreground">{s.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {data.friction_points.length > 0 && (
                  <div>
                    <p className="mb-1 font-medium">Worth talking about</p>
                    <ul className="space-y-1">
                      {data.friction_points.map((f, i) => (
                        <li key={i} className="flex gap-2">
                          <span aria-hidden>⚠️</span>
                          <span>
                            <span className="font-medium">{f.area}:</span>{" "}
                            <span className="text-muted-foreground">{f.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <p className="mb-1 font-medium">3 questions to discuss</p>
                  <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                    {data.discussion_questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ol>
                </div>

                <p className="rounded-lg border border-dashed p-2 text-xs text-muted-foreground">
                  {data.disclaimer}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
