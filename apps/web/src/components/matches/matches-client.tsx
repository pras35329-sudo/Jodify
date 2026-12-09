"use client";

import { ArrowRight, CalendarHeart, Clock, Heart, HeartHandshake, Send, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { MatchCard, type MatchCardData } from "@/components/matches/match-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Celebration = { name: string; conversationId: string | null; demo: boolean };

function untilTomorrow() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const h = Math.floor((next.getTime() - now.getTime()) / 36e5);
  const m = Math.floor(((next.getTime() - now.getTime()) % 36e5) / 6e4);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function MatchesClient() {
  const supabase = useMemo(() => createClient(), []);
  const [matches, setMatches] = useState<MatchCardData[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [sentCount, setSentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mlAvailable, setMlAvailable] = useState(true);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [undo, setUndo] = useState<MatchCardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, l] = await Promise.all([
        fetch("/api/matches/today", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/likes", { cache: "no-store" }).then((r) => r.json()).catch(() => ({})),
      ]);
      setMatches(t.matches ?? []);
      setMlAvailable(t.ml_available !== false);
      setLikeCount((l.received ?? []).length);
      setSentCount((l.sent ?? []).length);
    } catch {
      setError("Could not load your matches. Check your connection and refresh.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 7000);
    return () => clearTimeout(t);
  }, [undo]);

  async function conversationFor(matchId: string | null) {
    if (!matchId) return null;
    const { data } = await supabase.from("conversations").select("id").eq("match_id", matchId).maybeSingle();
    return data?.id ?? null;
  }

  async function like(card: MatchCardData) {
    const id = card.candidate_id;
    const name = card.profile.display_name ?? "Someone";
    setBusyId(id);
    setError(null);
    setMatches((prev) => prev.filter((m) => m.candidate_id !== id));
    try {
      const { data, error } = await supabase.rpc("register_like", { p_target: id });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.matched) {
        // They had already liked you → it's mutual right away.
        setCelebration({ name, conversationId: await conversationFor(row.match_id), demo: card.profile.is_demo });
        return;
      }
      if (card.profile.is_demo) {
        // Demo profiles decide using the reciprocal model (may accept you).
        const r = await fetch("/api/demo/react", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target_id: id }),
        })
          .then((x) => x.json())
          .catch(() => null);
        if (r?.matched) {
          setCelebration({ name, conversationId: r.conversation_id ?? null, demo: true });
          return;
        }
      }
      setSentCount((n) => n + 1);
      setNotice(`Like sent to ${name}. If they accept, a chat opens — you'll see it in Chats.`);
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
      setMatches((prev) => [card, ...prev]);
    } finally {
      setBusyId(null);
    }
  }

  async function pass(card: MatchCardData) {
    setMatches((prev) => prev.filter((m) => m.candidate_id !== card.candidate_id));
    const { error } = await supabase.rpc("register_pass", { p_target: card.candidate_id });
    if (error) {
      setError(error.message);
      setMatches((prev) => [card, ...prev]);
      return;
    }
    setUndo(card);
  }

  async function undoPass() {
    if (!undo) return;
    const card = undo;
    setUndo(null);
    const { error } = await supabase.rpc("undo_pass", { p_target: card.candidate_id });
    if (!error) setMatches((prev) => [card, ...prev]);
  }

  if (loading) {
    return (
      <div className="grid gap-5 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="h-[520px] animate-pulse rounded-3xl border bg-card" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {celebration && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/15 to-accent p-4 animate-pop-in">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-semibold">
              It&apos;s a match with {celebration.name}! Chat is now open.
              {celebration.demo && <span className="ml-1 font-normal text-muted-foreground">(demo profile)</span>}
            </span>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link href={celebration.conversationId ? `/chats/${celebration.conversationId}` : "/chats"}>Say hi</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCelebration(null)}>
              Later
            </Button>
          </div>
        </div>
      )}

      {notice && !celebration && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3 text-sm shadow-soft animate-pop-in">
          <span className="flex items-center gap-2">
            <Send className="h-4 w-4 text-primary" /> {notice}
          </span>
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* People who already like you → review on the Likes page */}
      {likeCount > 0 && (
        <Link
          href="/likes"
          className="group flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-gradient-to-r from-accent to-card p-4 shadow-soft transition-all hover:shadow-lift"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-glow">
              <Heart className="h-5 w-5 fill-current" />
            </span>
            <span>
              <span className="block font-semibold">
                {likeCount} {likeCount === 1 ? "person likes" : "people like"} you
              </span>
              <span className="text-sm text-muted-foreground">See their profiles, then accept or decline.</span>
            </span>
          </span>
          <ArrowRight className="h-5 w-5 text-primary transition-transform group-hover:translate-x-1" />
        </Link>
      )}

      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {!mlAvailable && (
        <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          The matching service isn&apos;t reachable right now. Start it with <code>uvicorn main:app</code> in{" "}
          <code>services/ml</code>, then refresh.
        </div>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-xl">Today</h2>
          {matches.length > 0 && <Badge variant="secondary">{matches.length} left</Badge>}
          {sentCount > 0 && (
            <Link href="/likes" className="ml-auto text-sm text-muted-foreground hover:text-foreground">
              {sentCount} waiting on a reply →
            </Link>
          )}
        </div>
        {matches.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border bg-card p-10 text-center shadow-soft">
            <HeartHandshake className="h-10 w-10 text-muted-foreground" />
            <p className="font-display text-xl font-semibold">You&apos;re all caught up for today</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Jodify shows a few thoughtful people a day — quality over endless swiping.
            </p>
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Clock className="h-4 w-4 text-primary" /> New set in {untilTomorrow()}
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/events">
                <CalendarHeart className="h-4 w-4" /> Meet people at a meetup
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {matches.map((m) => (
              <MatchCard
                key={m.candidate_id}
                data={m}
                busy={busyId === m.candidate_id}
                onLike={() => like(m)}
                onPass={() => pass(m)}
              />
            ))}
          </div>
        )}
      </section>

      {undo && (
        <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
          <div className="flex items-center gap-3 rounded-xl border bg-popover px-4 py-3 shadow-lg">
            <span className="text-sm">Passed on {undo.profile.display_name ?? "them"}</span>
            <Button size="sm" variant="outline" onClick={undoPass}>
              <Undo2 className="h-4 w-4" /> Undo
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
