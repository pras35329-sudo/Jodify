"use client";

import { Flag, Lightbulb, Send, ShieldAlert, ShieldX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FutureTogether } from "@/components/chat/future-together";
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

export function ChatRoom({
  conversationId,
  meId,
  other,
  initialStage,
  initialStatus,
  sharedInterests,
  initialMessages,
}: {
  conversationId: string;
  meId: string;
  other: { id: string; display_name: string | null; photo_url: string | null };
  initialStage: Stage;
  initialStatus: string;
  sharedInterests: string[];
  initialMessages: Message[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<Stage>(initialStage);
  const [status, setStatus] = useState(initialStatus);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [prompts, setPrompts] = useState<string[] | null>(null);
  const [showGoodbye, setShowGoodbye] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const closed = status === "closed";

  const addMessage = (m: Message) =>
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));

  // Realtime: new messages + conversation (stage/status) updates.
  useEffect(() => {
    const channel = supabase
      .channel(`conversation:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => addMessage(payload.new as Message),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${conversationId}`,
        },
        (payload) => {
          setStage((payload.new as any).stage);
          setStatus((payload.new as any).status);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send(text: string) {
    const body = text.trim();
    if (!body || closed) return;
    setError(null);
    // Route through moderation (F3/F13).
    const res = await fetch("/api/chat/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversation_id: conversationId, body }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not send message."); // e.g. 5-open-chats limit
      return;
    }
    if (data.message) addMessage(data.message as Message);
    setDraft("");
  }

  async function report(m: Message) {
    const reason = reasonForLabel(m.flagged_label ?? "other");
    const { error } = await supabase.from("reports").insert({
      reporter_id: meId,
      reported_user_id: other.id,
      message_id: m.id,
      reason,
    });
    if (!error) setReported((prev) => new Set(prev).add(m.id));
  }

  async function block() {
    if (!confirm(`Block ${other.display_name ?? "this person"}? They won't be able to reach you.`))
      return;
    await supabase.from("blocks").insert({ blocker_id: meId, blocked_id: other.id });
    await supabase
      .from("conversations")
      .update({ status: "closed", closed_by: meId, closed_reason: "blocked" })
      .eq("id", conversationId);
    router.push("/chats");
    router.refresh();
  }

  async function advanceStage() {
    const nxt = nextStage(stage);
    if (!nxt) return;
    setStage(nxt); // optimistic
    await supabase.from("conversations").update({ stage: nxt }).eq("id", conversationId);
  }

  async function loadPrompts() {
    setPrompts([]);
    try {
      const res = await fetch("/api/conversation/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage,
          shared_interests: sharedInterests,
          name_b: other.display_name,
        }),
      });
      const data = await res.json();
      setPrompts(data.prompts ?? []);
    } catch {
      setPrompts([]);
    }
  }

  async function sayGoodbye(text: string) {
    await send(text);
    await supabase
      .from("conversations")
      .update({ status: "closed", closed_by: meId, closed_reason: "polite_closure" })
      .eq("id", conversationId);
    setStatus("closed");
    setShowGoodbye(false);
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 overflow-hidden rounded-full bg-secondary">
            {other.photo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={other.photo_url} alt="" className="h-full w-full object-cover" />
            )}
          </div>
          <div>
            <p className="font-semibold leading-tight">{other.display_name ?? "Your match"}</p>
            <p className="text-xs text-muted-foreground">{STAGE_BLURB[stage]}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <FutureTogether conversationId={conversationId} />
          <Button variant="ghost" size="sm" onClick={block} title="Block">
            <ShieldX className="h-4 w-4" />
          </Button>
          <Link href="/chats" className="text-sm text-muted-foreground hover:text-foreground">
            All chats
          </Link>
        </div>
      </div>

      {/* Stage stepper (F11) */}
      <div className="flex items-center gap-2 border-b bg-secondary/30 px-4 py-2">
        {STAGES.map((s) => (
          <Badge key={s} variant={s === stage ? "default" : "outline"}>
            {STAGE_LABELS[s]}
          </Badge>
        ))}
        {nextStage(stage) && !closed && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={advanceStage}>
            Move to {STAGE_LABELS[nextStage(stage)!]} →
          </Button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.length === 0 && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            You matched! Say hello — or tap{" "}
            <span className="font-medium">Suggest a prompt</span> below.
          </p>
        )}
        {messages.map((m) => {
          const mine = m.sender_id === meId;
          const warn =
            m.flagged && !mine && m.flagged_label
              ? WARNING_COPY[m.flagged_label] ?? WARNING_COPY.toxicity
              : null;
          return (
            <div key={m.id} className="space-y-1">
              <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[75%] rounded-2xl px-3.5 py-2 text-sm",
                    mine
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : "rounded-bl-sm bg-secondary",
                  )}
                >
                  {m.body}
                </div>
              </div>

              {/* F3 / F13 — private warning to the recipient */}
              {warn && (
                <div className="mr-auto max-w-[85%] rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <div className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="h-4 w-4" />
                    {warn.title}
                  </div>
                  <p className="mt-1 text-muted-foreground">{warn.body}</p>
                  {m.flagged_label === "dowry" && (
                    <p className="mt-1 text-xs text-muted-foreground">{DOWRY_ACT_INFO}</p>
                  )}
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
        <div ref={bottomRef} />
      </div>

      {/* Prompt suggestions */}
      {prompts && prompts.length > 0 && !closed && (
        <div className="border-t bg-accent/30 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Suggested prompts</p>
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

      {error && <p className="px-4 pt-2 text-sm text-destructive">{error}</p>}

      {/* Composer / closed state */}
      {closed ? (
        <div className="border-t bg-card p-4 text-center text-sm text-muted-foreground">
          This conversation has been closed.
        </div>
      ) : (
        <div className="border-t bg-card p-3">
          <div className="mb-2 flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadPrompts}>
              <Lightbulb className="h-4 w-4" /> Suggest a prompt
            </Button>
            <div className="relative ml-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowGoodbye((v) => !v)}
              >
                End politely
              </Button>
              {showGoodbye && (
                <div className="absolute bottom-10 right-0 z-10 w-72 rounded-lg border bg-popover p-2 shadow-md">
                  <p className="px-1 pb-1 text-xs text-muted-foreground">
                    A respectful goodbye beats going quiet.
                  </p>
                  {GOODBYE_TEMPLATES.map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => sayGoodbye(t.text)}
                      className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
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
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              rows={1}
              placeholder="Write a message…"
              className="max-h-32 flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button type="submit" size="icon" disabled={!draft.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
