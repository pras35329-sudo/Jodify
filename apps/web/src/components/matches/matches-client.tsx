"use client";

import { CalendarHeart, Clock, HeartHandshake, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Avatar } from "@/components/avatar";
import { MatchCard, type MatchCardData } from "@/components/matches/match-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/utils";

type Person = {
  id: string;
  at: string;
  display_name: string | null;
  age: number | null;
  city: string | null;
  profession: string | null;
  is_demo: boolean;
  is_verified: boolean;
  photo_url: string | null;
  photo_blurred: boolean;
};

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
  const [likesYou, setLikesYou] = useState<Person[]>([]);
  const [waiting, setWaiting] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mlAvailable, setMlAvailable] = useState(true);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [undo, setUndo] = useState<MatchCardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, l] = await Promise.all([
        fetch("/api/matches/today", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/likes", { cache: "no-store" }).then((r) => r.json()),
      ]);
      setMatches(t.matches ?? []);
      setMlAvailable(t.ml_available !== false);
      setLikesYou(l.likes_you ?? []);
      setWaiting(l.waiting ?? []);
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

  /** Like someone (from today's set or "Likes you"). Returns true on a match. */
  async function like(id: string, name: string | null, isDemo: boolean) {
    setBusyId(id);
    setError(null);
    try {
      const { data, error } = await supabase.rpc("register_like", { p_target: id });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.matched) {
        setCelebration({ name: name ?? "Someone", conversationId: await conversationFor(row.match_id), demo: isDemo });
      } else if (isDemo) {
        // Demo profiles decide using the reciprocal model (may like you back).
        const r = await fetch("/api/demo/react", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target_id: id }),
        }).then((x) => x.json()).catch(() => null);
        if (r?.matched) {
          setCelebration({ name: name ?? "Someone", conversationId: r.conversation_id ?? null, demo: true });
        }
      }
      return !!row?.matched;
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function likeFromToday(card: MatchCardData) {
    setMatches((prev) => prev.filter((m) => m.candidate_id !== card.candidate_id));
    const matched = await like(card.candidate_id, card.profile.display_name, card.profile.is_demo);
    setLikesYou((prev) => prev.filter((p) => p.id !== card.candidate_id));
    if (!matched) await load(); // refresh "Waiting on them" (and any demo match)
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

  async function likeBack(p: Person) {
    setLikesYou((prev) => prev.filter((x) => x.id !== p.id));
    await like(p.id, p.display_name, p.is_demo);
    setMatches((prev) => prev.filter((m) => m.candidate_id !== p.id));
  }

  async function passOnLiker(p: Person) {
    setLikesYou((prev) => prev.filter((x) => x.id !== p.id));
    await supabase.rpc("register_pass", { p_target: p.id });
  }

  if (loading) {
    return (
      <div className="grid gap-5 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="h-[520px] animate-pulse rounded-2xl border bg-card" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {celebration && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/15 to-accent p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-semibold">
              It&apos;s a match with {celebration.name}!
              {celebration.demo && (
                <span className="ml-1 font-normal text-muted-foreground">(demo profile)</span>
              )}
            </span>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link href={celebration.conversationId ? `/chats/${celebration.conversationId}` : "/chats"}>
                Say hi
              </Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCelebration(null)}>
              Later
            </Button>
          </div>
        </div>
      )}

      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {!mlAvailable && (
        <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          The matching service isn&apos;t reachable right now. Start it with{" "}
          <code>uvicorn main:app</code> in <code>services/ml</code>, then refresh.
        </div>
      )}

      {/* Likes you */}
      {likesYou.length > 0 && (
        <section id="likes" className="scroll-mt-20">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-lg font-semibold">Likes you</h2>
            <Badge>{likesYou.length}</Badge>
            <span className="text-sm text-muted-foreground">Like back to match instantly.</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {likesYou.map((p) => (
              <div key={p.id} className="w-44 shrink-0 rounded-2xl border bg-card p-3 text-center shadow-sm">
                <Avatar name={p.display_name} url={p.photo_url} blurred={p.photo_blurred} size={72} className="mx-auto" />
                <p className="mt-2 truncate font-semibold">
                  {p.display_name ?? "Someone"}
                  {p.age != null && <span className="font-normal text-muted-foreground">, {p.age}</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{p.city ?? " "}</p>
                <div className="mt-1 flex justify-center gap-1">
                  {p.is_verified && <Badge variant="success">Verified</Badge>}
                  {p.is_demo && <Badge variant="outline">Demo</Badge>}
                </div>
                <div className="mt-3 flex gap-1.5">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => passOnLiker(p)} disabled={busyId === p.id}>
                    Pass
                  </Button>
                  <Button size="sm" className="flex-1" onClick={() => likeBack(p)} disabled={busyId === p.id}>
                    Like
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Today's set */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-lg font-semibold">Today</h2>
          {matches.length > 0 && <Badge variant="secondary">{matches.length} left</Badge>}
        </div>
        {matches.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
            <HeartHandshake className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">You&apos;re all caught up for today</p>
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
                onLike={() => likeFromToday(m)}
                onPass={() => pass(m)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Waiting on them */}
      {waiting.length > 0 && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-lg font-semibold">Waiting on them</h2>
            <span className="text-sm text-muted-foreground">
              You liked them — if they like you back, a chat opens.
            </span>
          </div>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {waiting.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={p.display_name} url={p.photo_url} blurred={p.photo_blurred} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {p.display_name ?? "Someone"}
                    {p.age != null && <span className="font-normal text-muted-foreground">, {p.age}</span>}
                    {p.is_demo && <Badge variant="outline" className="ml-2">Demo</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[p.city, p.profession].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">Liked {timeAgo(p.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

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
