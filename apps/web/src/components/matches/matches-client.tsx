"use client";

import { HeartHandshake, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { MatchCard, type MatchCardData } from "@/components/matches/match-card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function MatchesClient() {
  const supabase = createClient();
  const [matches, setMatches] = useState<MatchCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mlAvailable, setMlAvailable] = useState(true);
  const [matchedName, setMatchedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/matches/today");
        const data = await res.json();
        setMatches(data.matches ?? []);
        setMlAvailable(data.ml_available !== false);
      } catch {
        setError("Could not load today's matches.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function act(id: string, kind: "like" | "pass") {
    setBusyId(id);
    setError(null);
    const card = matches.find((m) => m.candidate_id === id);
    try {
      if (kind === "like") {
        const { data, error } = await supabase.rpc("register_like", { p_target: id });
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.matched) {
          setMatchedName(card?.profile.display_name ?? "Someone");
        }
      } else {
        const { error } = await supabase.rpc("register_pass", { p_target: id });
        if (error) throw error;
      }
      setMatches((prev) => prev.filter((m) => m.candidate_id !== id));
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <p className="text-center text-muted-foreground">Finding your matches…</p>;
  }

  return (
    <div className="space-y-5">
      {matchedName && (
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-primary/10 p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-medium">It&apos;s a match with {matchedName}!</span>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link href="/chats">Open chats</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMatchedName(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!mlAvailable && (
        <div className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          The matching service isn&apos;t reachable right now. Start it with{" "}
          <code>uvicorn main:app</code> in <code>services/ml</code>, and make sure
          profiles have been embedded (<code>POST /embed/backfill</code>).
        </div>
      )}

      {matches.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-10 text-center">
          <HeartHandshake className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">You&apos;re all caught up for today</p>
          <p className="text-sm text-muted-foreground">
            Jodify shows a small, curated set each day — quality over endless swiping.
            Check back tomorrow.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {matches.map((m) => (
            <MatchCard
              key={m.candidate_id}
              data={m}
              busy={busyId === m.candidate_id}
              onLike={(id) => act(id, "like")}
              onPass={(id) => act(id, "pass")}
            />
          ))}
        </div>
      )}
    </div>
  );
}
