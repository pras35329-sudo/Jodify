"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";

import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

// LiveKit pulls in a large client bundle — only load it when a call actually starts.
const CallClient = dynamic(() => import("./call-client").then((m) => m.CallClient), { ssr: false });

type Active = { callId: string; token: string; url: string } | null;
type Incoming = { callId: string } | null;

/**
 * Video-call entry point shown in a chat (Phase 18).
 *
 * Caller: "Video call" → /api/calls/request → show "Ringing…" and WAIT.
 *         A Realtime subscription on the call row joins once the callee flips
 *         it to 'accepted'/'live' (the caller must not request a token before
 *         then, or the token route rejects it as "not active").
 * Callee: Realtime INSERT on `calls` rings an Accept/Decline dialog →
 *         /api/calls/respond (accept) → /api/calls/token → join.
 */
export function CallLauncher({
  conversationId,
  meId,
  otherName,
  canCall,
}: {
  conversationId: string;
  meId: string;
  otherName: string;
  canCall: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [active, setActive] = useState<Active>(null);
  const [incoming, setIncoming] = useState<Incoming>(null);
  const [ringing, setRinging] = useState<string | null>(null); // callId the caller is waiting on
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const joiningRef = useRef(false); // guard against double-join on repeated events

  const getToken = useCallback(async (callId: string) => {
    const res = await fetch("/api/calls/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ call_id: callId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Could not join the call");
    return data as { token: string; url: string };
  }, []);

  const join = useCallback(
    async (callId: string) => {
      if (joiningRef.current || active) return;
      joiningRef.current = true;
      try {
        const { token, url } = await getToken(callId);
        setRinging(null);
        setActive({ callId, token, url });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not join the call");
        setRinging(null);
      } finally {
        joiningRef.current = false;
      }
    },
    [active, getToken],
  );

  // --- Caller: start a call, then wait for the callee to accept -------------
  const startCall = useCallback(async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/calls/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start the call");
      setRinging(data.call_id); // show "Ringing…"; the subscription below joins on accept
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }, [conversationId]);

  // Caller: watch the call we started; join when accepted, clear if it ends.
  useEffect(() => {
    if (!ringing) return;
    const channel = supabase
      .channel(`call:${ringing}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${ringing}` },
        (payload) => {
          const row = payload.new as { status: string };
          if (row.status === "accepted" || row.status === "live") {
            join(ringing);
          } else if (["declined", "cancelled", "ended"].includes(row.status)) {
            setRinging(null);
            setNotice(row.status === "declined" ? `${otherName} declined the call.` : "Call ended.");
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [ringing, supabase, join, otherName]);

  const cancelRinging = useCallback(async () => {
    const callId = ringing;
    setRinging(null);
    if (callId) {
      await fetch("/api/calls/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call_id: callId, reason: "cancelled" }),
      }).catch(() => {});
    }
  }, [ringing]);

  // --- Callee: ring on incoming requests ------------------------------------
  useEffect(() => {
    const channel = supabase
      .channel(`calls:${meId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "calls", filter: `callee_id=eq.${meId}` },
        (payload) => {
          const row = payload.new as { id: string; status: string };
          if (row.status === "requested") setIncoming({ callId: row.id });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [meId, supabase]);

  const respond = useCallback(
    async (accept: boolean) => {
      const callId = incoming?.callId;
      if (!callId) return;
      setIncoming(null);
      if (!accept) {
        await fetch("/api/calls/respond", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call_id: callId, action: "decline" }),
        }).catch(() => {});
        return;
      }
      setBusy(true);
      try {
        const res = await fetch("/api/calls/respond", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call_id: callId, action: "accept" }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not accept the call");
        await join(callId);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not join the call");
      } finally {
        setBusy(false);
      }
    },
    [incoming, join],
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canCall || busy || !!ringing}
        onClick={startCall}
        title={canCall ? "Start a video call" : "Both of you must be verified and at the Values stage"}
      >
        📹 Video call
      </Button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {notice && !ringing && <p className="mt-1 text-xs text-muted-foreground">{notice}</p>}

      {ringing && !active && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl dark:bg-neutral-900">
            <p className="text-lg font-semibold">Ringing {otherName}…</p>
            <p className="mt-1 text-sm text-neutral-500">Waiting for them to accept.</p>
            <div className="mx-auto mt-4 h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-700" />
            <Button className="mt-5 w-full" variant="outline" onClick={cancelRinging}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {incoming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl dark:bg-neutral-900">
            <p className="text-lg font-semibold">Incoming video call</p>
            <p className="mt-1 text-sm text-neutral-500">{otherName} wants to video call you.</p>
            <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              🛡️ Calls are monitored by our AI safety guard. Nudity, obscene gestures or abusive
              language will end the call and may suspend the account.
            </p>
            <div className="mt-4 flex gap-3">
              <Button className="flex-1" variant="outline" onClick={() => respond(false)}>
                Decline
              </Button>
              <Button className="flex-1" onClick={() => respond(true)} disabled={busy}>
                Accept
              </Button>
            </div>
          </div>
        </div>
      )}

      {active && (
        <CallClient
          callId={active.callId}
          token={active.token}
          url={active.url}
          onClose={() => setActive(null)}
        />
      )}
    </>
  );
}
