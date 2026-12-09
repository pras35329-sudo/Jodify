"use client";

import {
  ArrowLeft,
  BadgeCheck,
  Flag,
  HeartHandshake,
  Lightbulb,
  Loader2,
  MoreVertical,
  Send,
  ShieldAlert,
  ShieldX,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/avatar";
import { FutureTogether } from "@/components/chat/future-together";
import { CallLauncher } from "@/components/calls/call-launcher";
import { ToneResultCard, checkTone, type ToneResult } from "@/components/tools/tone-check";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { DOWRY_ACT_INFO, WARNING_COPY, reasonForLabel } from "@/lib/safety";
import { cn } from "@/lib/utils";
import {
  GOODBYE_TEMPLATES,
  STAGE_BLURB,
  STAGE_LABELS,
  STAGES,
  nextStage,
  type Stage,
} from "@/lib/chat";

type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  flagged?: boolean;
  flagged_label?: string | null;
};

type Other = {
  id: string;
  display_name: string | null;
  photo_url: string | null;
  photo_blurred: boolean;
  is_demo: boolean;
  is_verified: boolean;
  last_active_at: string | null;
};

const MAX_LEN = 2000;
const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or abuse" },
  { value: "scam", label: "Scam or asking for money" },
  { value: "dowry_demand", label: "Dowry or gift demands" },
  { value: "fake_profile", label: "Fake profile" },
  { value: "hate_speech", label: "Hate speech" },
  { value: "nudity", label: "Nudity or sexual content" },
  { value: "underage", label: "Seems under 18" },
  { value: "other", label: "Something else" },
];


export function ChatRoom({
  conversationId,
  meId,
  other,
  initialStage,
  initialStatus,
  closedByMe,
  blockedByMe,
  sharedInterests,
  initialMessages,
}: {
  conversationId: string;
  meId: string;
  other: Other;
  initialStage: Stage;
  initialStatus: string;
  closedByMe: boolean;
  blockedByMe: boolean;
  sharedInterests: string[];
  initialMessages: Message[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<Stage>(initialStage);
  const [status, setStatus] = useState(initialStatus);
  const [iClosed, setIClosed] = useState(closedByMe);
  const [iBlocked, setIBlocked] = useState(blockedByMe);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompts, setPrompts] = useState<string[] | null>(null);
  const [tone, setTone] = useState<ToneResult | null>(null);
  const [checkingTone, setCheckingTone] = useState(false);
  const [panel, setPanel] = useState<"none" | "goodbye" | "menu" | "report">("none");
  const [notice, setNotice] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>();

  const closed = status === "closed";
  const name = other.display_name ?? "your match";

  // Merge new messages (from Realtime, polling or our own send) — no
  // duplicates, always in time order.
  const seenIds = useRef(new Set(initialMessages.map((m) => m.id)));
  const mergeMessages = useCallback(
    (incoming: Message[]) => {
      const fresh = incoming.filter((m) => !seenIds.current.has(m.id));
      if (!fresh.length) return;
      fresh.forEach((m) => seenIds.current.add(m.id));
      setMessages((prev) => [...prev, ...fresh].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      if (fresh.some((m) => m.sender_id !== meId)) {
        setTyping(false);
        supabase.rpc("mark_conversation_read", { p_conversation: conversationId });
      }
    },
    [conversationId, meId, supabase],
  );
  const addMessage = (m: Message) => mergeMessages([m]);

  const lastAt = useRef<string | null>(initialMessages.at(-1)?.created_at ?? null);
  useEffect(() => {
    lastAt.current = messages.at(-1)?.created_at ?? lastAt.current;
  }, [messages]);

  // Live updates. Realtime delivers instantly; a light poll is the safety net
  // (e.g. flaky network, or Realtime not yet authorised) so a message always
  // shows up without refreshing.
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    (async () => {
      // Realtime enforces RLS with the socket's token. Attach the signed-in
      // user's token BEFORE subscribing, or the database silently filters
      // every event out (the "I have to refresh" bug).
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) supabase.realtime.setAuth(session.access_token);
      if (cancelled) return;

      channel = supabase
        .channel(`conversation:${conversationId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          (payload) => mergeMessages([payload.new as Message]),
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${conversationId}` },
          (payload) => {
            setStage((payload.new as any).stage);
            setStatus((payload.new as any).status);
          },
        )
        .subscribe((s) => setLive(s === "SUBSCRIBED"));
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, mergeMessages, supabase]);

  const poll = useCallback(async () => {
    let q = supabase
      .from("messages")
      .select("id, sender_id, body, created_at, flagged, flagged_label")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(100);
    if (lastAt.current) q = q.gt("created_at", lastAt.current);
    const [{ data }, { data: convo }] = await Promise.all([
      q,
      supabase.from("conversations").select("stage, status").eq("id", conversationId).maybeSingle(),
    ]);
    if (data?.length) mergeMessages(data as Message[]);
    if (convo) {
      setStage(convo.stage as Stage);
      setStatus(convo.status);
    }
  }, [conversationId, mergeMessages, supabase]);

  useEffect(() => {
    // Fast poll while Realtime isn't connected; slow safety poll once it is.
    const every = live ? 15000 : 3000;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") poll();
    }, every);
    const onFocus = () => poll();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [live, poll]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, typing]);

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  async function send(text: string) {
    const body = text.trim();
    if (!body || closed || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId, body }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not send message.");
        return;
      }
      if (data.message) addMessage(data.message as Message);
      setDraft("");
      setPrompts(null);
      if (other.is_demo) {
        setTyping(true);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(false), 25000);
      }
    } catch {
      setError("You seem to be offline. Your message wasn't sent.");
    } finally {
      setSending(false);
    }
  }

  async function report(m: Message | null, reason?: string) {
    const { error } = await supabase.from("reports").insert({
      reporter_id: meId,
      reported_user_id: other.id,
      message_id: m?.id ?? null,
      reason: reason ?? reasonForLabel(m?.flagged_label ?? "other"),
    });
    if (error) return setError(error.message);
    if (m) setReported((prev) => new Set(prev).add(m.id));
    setPanel("none");
    setNotice("Thanks — our moderators will review this. You can also block them.");
  }

  async function block() {
    if (!confirm(`Block ${name}? They won't be able to message or see you.`)) return;
    // Idempotent: upsert ignores an existing block instead of raising a
    // primary-key error, so pressing Block when already blocked is harmless.
    const { error } = await supabase
      .from("blocks")
      .upsert({ blocker_id: meId, blocked_id: other.id }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
    if (error) return setError(error.message);
    await supabase
      .from("conversations")
      .update({ status: "closed", closed_by: meId, closed_reason: "blocked" })
      .eq("id", conversationId);
    setIBlocked(true);
    setStatus("closed");
    setIClosed(true);
    setPanel("none");
    setNotice(`You blocked ${name}. Unblock from the menu to resume.`);
    router.refresh();
  }

  async function unblock() {
    // Clear EVERY block I hold against this person (there is at most one per the
    // table's primary key, but filtering by id is robust to any stale state).
    const { error } = await supabase
      .from("blocks")
      .delete()
      .eq("blocker_id", meId)
      .eq("blocked_id", other.id);
    if (error) return setError(error.message);
    // Reopen the conversation only if it was closed by this block.
    await supabase
      .from("conversations")
      .update({ status: "active", closed_by: null, closed_reason: null })
      .eq("id", conversationId)
      .eq("closed_reason", "blocked");
    setIBlocked(false);
    setStatus("active");
    setIClosed(false);
    setPanel("none");
    // If the OTHER person also blocked me, chat stays closed by design — tell
    // the user why instead of leaving them confused.
    const { data: reverse } = await supabase
      .from("blocks")
      .select("blocker_id")
      .eq("blocker_id", other.id)
      .eq("blocked_id", meId)
      .maybeSingle();
    setNotice(
      reverse
        ? `You unblocked ${name}. They still have you blocked, so the chat stays closed until they unblock you.`
        : `You unblocked ${name}. You can chat again.`,
    );
    router.refresh();
  }

  async function advanceStage() {
    const nxt = nextStage(stage);
    if (!nxt) return;
    setStage(nxt);
    await supabase.from("conversations").update({ stage: nxt }).eq("id", conversationId);
  }

  async function loadPrompts() {
    setPrompts([]);
    try {
      const res = await fetch("/api/conversation/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, shared_interests: sharedInterests, name_b: other.display_name }),
      });
      const data = await res.json();
      setPrompts(data.prompts ?? []);
    } catch {
      setPrompts(null);
      setError("Couldn't load prompts right now.");
    }
  }

  async function runToneCheck() {
    if (!draft.trim()) return;
    setCheckingTone(true);
    try {
      setTone(await checkTone(draft));
    } catch {
      setError("The tone coach isn't available right now.");
    } finally {
      setCheckingTone(false);
    }
  }

  async function sayGoodbye(text: string) {
    await send(text);
    const { error } = await supabase
      .from("conversations")
      .update({ status: "closed", closed_by: meId, closed_reason: "polite_closure" })
      .eq("id", conversationId);
    if (error) return setError(error.message);
    setStatus("closed");
    setIClosed(true);
    setPanel("none");
  }

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Header */}
      <div className="flex items-center gap-2 border-b bg-card px-2 py-2.5 sm:px-4">
        <Link href="/chats" className="rounded-full p-2 hover:bg-accent" aria-label="Back to chats">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <Avatar name={other.display_name} url={other.photo_url} blurred={other.photo_blurred} size={40} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold leading-tight">
            {name}
            {other.is_verified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-500" aria-label="Verified" />}
            {other.is_demo && <Badge variant="outline" className="shrink-0">Demo</Badge>}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {typing ? "typing…" : STAGE_BLURB[stage]}
          </p>
        </div>
        {!other.is_demo && (
          <CallLauncher
            conversationId={conversationId}
            meId={meId}
            otherName={name}
            canCall={!closed && (stage === "values" || stage === "future")}
          />
        )}
        <FutureTogether conversationId={conversationId} />
        <div className="relative">
          <Button variant="ghost" size="icon" aria-label="More options" onClick={() => setPanel(panel === "menu" ? "none" : "menu")}>
            <MoreVertical className="h-5 w-5" />
          </Button>
          {panel === "menu" && (
            <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border bg-popover p-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => setPanel("report")}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-accent"
              >
                <Flag className="h-4 w-4" /> Report {other.display_name ?? "user"}
              </button>
              {iBlocked ? (
                <button
                  type="button"
                  onClick={unblock}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-emerald-600 hover:bg-accent"
                >
                  <ShieldX className="h-4 w-4" /> Unblock
                </button>
              ) : (
                <button
                  type="button"
                  onClick={block}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-destructive hover:bg-accent"
                >
                  <ShieldX className="h-4 w-4" /> Block
                </button>
              )}
            </div>
          )}
          {panel === "report" && (
            <div className="absolute right-0 z-20 mt-1 w-64 rounded-xl border bg-popover p-1.5 shadow-lg">
              <p className="px-3 py-1.5 text-xs text-muted-foreground">Why are you reporting {name}?</p>
              {REPORT_REASONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => report(null, r.value)}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-accent"
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Stage stepper (F11) */}
      <div className="flex items-center gap-2 overflow-x-auto border-b bg-secondary/30 px-4 py-2">
        {STAGES.map((s) => (
          <Badge key={s} variant={s === stage ? "default" : "outline"}>
            {STAGE_LABELS[s]}
          </Badge>
        ))}
        {nextStage(stage) && !closed && (
          <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={advanceStage}>
            Move to {STAGE_LABELS[nextStage(stage)!]} →
          </Button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="mx-auto mt-8 max-w-sm text-center">
            <Avatar name={other.display_name} url={other.photo_url} blurred={other.photo_blurred} size={72} className="mx-auto" />
            <p className="mt-3 font-semibold">You and {name} matched</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {sharedInterests.length
                ? `You both like ${sharedInterests.slice(0, 2).join(" and ")} — a great place to start.`
                : "Say hello, or tap “Suggest a prompt” below."}
            </p>
          </div>
        )}
        {messages.map((m, idx) => {
          const mine = m.sender_id === meId;
          const prev = messages[idx - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const warn =
            m.flagged && !mine && m.flagged_label ? WARNING_COPY[m.flagged_label] ?? WARNING_COPY.toxicity : null;
          return (
            <div key={m.id} className="space-y-1">
              {newDay && (
                <p className="py-2 text-center text-xs font-medium text-muted-foreground"><LocalTime iso={m.created_at} kind="day" /></p>
              )}
              <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[78%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm",
                    mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-secondary",
                  )}
                >
                  {m.body}
                  <span
                    className={cn(
                      "ml-2 inline-block translate-y-0.5 text-[10px]",
                      mine ? "text-primary-foreground/70" : "text-muted-foreground",
                    )}
                  >
                    <LocalTime iso={m.created_at} kind="time" />
                  </span>
                </div>
              </div>

              {/* F3 / F13 — private warning to the recipient */}
              {warn && (
                <div className="mr-auto max-w-[85%] rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <div className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="h-4 w-4" />
                    {warn.title}
                  </div>
                  <p className="mt-1 text-muted-foreground">{warn.body}</p>
                  {m.flagged_label === "dowry" && <p className="mt-1 text-xs text-muted-foreground">{DOWRY_ACT_INFO}</p>}
                  <button
                    type="button"
                    onClick={() => report(m)}
                    disabled={reported.has(m.id)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-destructive disabled:opacity-60"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {reported.has(m.id) ? "Reported" : "Report this"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {typing && (
          <div className="flex justify-start">
            <div className="flex gap-1 rounded-2xl rounded-bl-sm bg-secondary px-4 py-3">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {tone && !closed && (
        <div className="border-t bg-card px-3 pt-3">
          <ToneResultCard
            result={tone}
            onUse={(t) => {
              setDraft(t);
              setTone(null);
            }}
            onDismiss={() => setTone(null)}
          />
        </div>
      )}

      {prompts && !closed && (
        <div className="border-t bg-accent/30 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            {prompts.length ? "Tap a prompt to use it" : "Finding prompts…"}
          </p>
          <div className="flex flex-wrap gap-2">
            {prompts.map((p, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setDraft(p)}
                className="rounded-full border bg-card px-3 py-1.5 text-left text-xs hover:bg-accent"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      {(error || notice) && (
        <p className={cn("px-4 pt-2 text-sm", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? notice}
        </p>
      )}

      {closed ? (
        <div className="border-t bg-card p-4 text-center text-sm text-muted-foreground">
          {iClosed
            ? "You closed this conversation. Thank you for saying goodbye kindly."
            : `${name} closed this conversation kindly. Wishing you the best — there are new people tomorrow.`}
        </div>
      ) : (
        <div className="border-t bg-card p-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mb-2 flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadPrompts}>
              <Lightbulb className="h-4 w-4" /> Suggest a prompt
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={runToneCheck}
              disabled={!draft.trim() || checkingTone}
              title="Check how your message might land (Gottman's Four Horsemen)"
            >
              {checkingTone ? <Loader2 className="h-4 w-4 animate-spin" /> : <HeartHandshake className="h-4 w-4" />}
              <span className="hidden sm:inline">Check tone</span>
            </Button>
            <div className="relative ml-auto">
              <Button variant="ghost" size="sm" onClick={() => setPanel(panel === "goodbye" ? "none" : "goodbye")}>
                End politely
              </Button>
              {panel === "goodbye" && (
                <div className="absolute bottom-10 right-0 z-10 w-72 rounded-xl border bg-popover p-2 shadow-lg">
                  <p className="px-1 pb-1 text-xs text-muted-foreground">A respectful goodbye beats going quiet.</p>
                  {GOODBYE_TEMPLATES.map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => sayGoodbye(t.text)}
                      className="block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <div className="relative flex-1">
              <textarea
                value={draft}
                maxLength={MAX_LEN}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (tone) setTone(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
                rows={1}
                placeholder={`Message ${other.display_name ?? ""}…`}
                aria-label="Message"
                className="max-h-32 w-full resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {draft.length > MAX_LEN - 200 && (
                <span className="absolute bottom-1 right-2 text-[10px] text-muted-foreground">
                  {draft.length}/{MAX_LEN}
                </span>
              )}
            </div>
            <Button type="submit" size="icon" disabled={!draft.trim() || sending} aria-label="Send">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
