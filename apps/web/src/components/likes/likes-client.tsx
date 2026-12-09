"use client";

import { ArrowLeft, Heart, Lock, MessageCircle, Send, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Avatar } from "@/components/avatar";
import { MatchCard, type MatchCardData } from "@/components/matches/match-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn, timeAgo } from "@/lib/utils";

type Received = MatchCardData & { liked_at: string };
type Sent = {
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

export function LikesClient() {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"received" | "sent">("received");
  const [received, setReceived] = useState<Received[]>([]);
  const [sent, setSent] = useState<Sent[]>([]);
  const [open, setOpen] = useState<Received | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matched, setMatched] = useState<{ name: string; conversationId: string | null } | null>(null);
  const [undo, setUndo] = useState<Received | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/likes", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setReceived(d.received ?? []);
      setSent(d.sent ?? []);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't load your likes. Please refresh.");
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

  async function accept(card: Received) {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc("register_like", { p_target: card.candidate_id });
    setBusy(false);
    if (error) return setError(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    let conversationId: string | null = null;
    if (row?.match_id) {
      const { data: c } = await supabase.from("conversations").select("id").eq("match_id", row.match_id).maybeSingle();
      conversationId = c?.id ?? null;
    }
    setReceived((prev) => prev.filter((x) => x.candidate_id !== card.candidate_id));
    setOpen(null);
    setMatched({ name: card.profile.display_name ?? "your match", conversationId });
  }

  async function decline(card: Received) {
    setBusy(true);
    const { error } = await supabase.rpc("register_pass", { p_target: card.candidate_id });
    setBusy(false);
    if (error) return setError(error.message);
    setReceived((prev) => prev.filter((x) => x.candidate_id !== card.candidate_id));
    setOpen(null);
    setUndo(card);
  }

  async function undoDecline() {
    if (!undo) return;
    const card = undo;
    setUndo(null);
    const { error } = await supabase.rpc("undo_pass", { p_target: card.candidate_id });
    if (!error) setReceived((prev) => [card, ...prev]);
  }

  // --- Full profile view -----------------------------------------------------
  if (open) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <button
          type="button"
          onClick={() => setOpen(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> All likes
        </button>
        <p className="rounded-xl bg-accent/60 p-3 text-sm">
          <span className="font-semibold">{open.profile.display_name ?? "This person"}</span> liked you{" "}
          {timeAgo(open.liked_at)} ago. Accept to match and start chatting — or decline; they&apos;re
          never told.
        </p>
        <MatchCard
          data={open}
          busy={busy}
          likeLabel="Accept"
          passLabel="Decline"
          onLike={() => accept(open)}
          onPass={() => decline(open)}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {matched && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/15 to-accent p-4 animate-pop-in">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-semibold">You and {matched.name} are a match! Chat is now open.</span>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link href={matched.conversationId ? `/chats/${matched.conversationId}` : "/chats"}>
                <MessageCircle className="h-4 w-4" /> Say hi
              </Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMatched(null)}>
              Later
            </Button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-xl border bg-card p-1 shadow-sm" role="tablist">
        {([
          ["received", "Received", received.length, Heart],
          ["sent", "Sent", sent.length, Send],
        ] as const).map(([key, label, count, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
              tab === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
            <span className={cn("rounded-full px-1.5 text-xs", tab === key ? "bg-white/20" : "bg-secondary")}>{count}</span>
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-3xl border bg-card" />
          ))}
        </div>
      ) : tab === "received" ? (
        received.length === 0 ? (
          <Empty
            icon={Heart}
            title="No new likes yet"
            text="When someone likes your profile, they'll appear here. You choose who to accept — chat only opens when you both say yes."
            cta={{ href: "/profile", label: "Strengthen my profile" }}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {received.map((c) => {
              const p = c.profile;
              const photo = p.photo_urls[0];
              const pct = c.score == null ? null : Math.round(c.score * 100);
              return (
                <button
                  key={c.candidate_id}
                  type="button"
                  onClick={() => setOpen(c)}
                  className="group overflow-hidden rounded-3xl border bg-card text-left shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift animate-fade-up"
                >
                  <div className="relative aspect-[4/3] bg-gradient-to-br from-primary/20 via-accent to-secondary">
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        {p.photo_blurred ? <Lock className="h-8 w-8 text-primary/60" /> : <Avatar name={p.display_name} size={84} />}
                      </div>
                    )}
                    {pct != null && (
                      <Badge variant="glass" className="absolute right-3 top-3 font-semibold">
                        {pct}% match
                      </Badge>
                    )}
                    {p.is_demo && (
                      <Badge variant="glass" className="absolute left-3 top-3">
                        Demo
                      </Badge>
                    )}
                  </div>
                  <div className="space-y-1.5 p-4">
                    <p className="font-display text-xl font-semibold">
                      {p.display_name ?? "Someone"}
                      {p.age != null && <span className="ml-1.5 font-sans text-base font-normal text-muted-foreground">{p.age}</span>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {[p.city, p.profession].filter(Boolean).join(" · ") || " "}
                    </p>
                    <p className="line-clamp-2 text-sm">{c.explanation}</p>
                    <p className="pt-1 text-xs font-semibold text-primary group-hover:underline">
                      View profile & decide →
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : sent.length === 0 ? (
        <Empty
          icon={Send}
          title="No pending likes"
          text="People you like from your daily matches wait here until they decide."
          cta={{ href: "/matches", label: "See today's matches" }}
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {sent.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={p.display_name} url={p.photo_url} blurred={p.photo_blurred} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {p.display_name ?? "Someone"}
                  {p.age != null && <span className="font-normal text-muted-foreground">, {p.age}</span>}
                  {p.is_demo && <Badge variant="outline" className="ml-2">Demo</Badge>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{[p.city, p.profession].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="text-xs text-muted-foreground">Waiting · {timeAgo(p.at)}</span>
            </li>
          ))}
        </ul>
      )}

      {undo && (
        <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
          <div className="flex items-center gap-3 rounded-xl border bg-popover px-4 py-3 shadow-lg">
            <span className="text-sm">Declined {undo.profile.display_name ?? "them"}</span>
            <Button size="sm" variant="outline" onClick={undoDecline}>
              <Undo2 className="h-4 w-4" /> Undo
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({
  icon: Icon,
  title,
  text,
  cta,
}: {
  icon: typeof Heart;
  title: string;
  text: string;
  cta: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border bg-card p-10 text-center shadow-soft">
      <Icon className="h-10 w-10 text-muted-foreground" />
      <p className="font-display text-xl font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      <Button asChild variant="outline" size="sm">
        <Link href={cta.href}>{cta.label}</Link>
      </Button>
    </div>
  );
}
