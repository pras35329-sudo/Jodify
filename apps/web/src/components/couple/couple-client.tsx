"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CoupleTrend, type TrendPoint } from "@/components/couple/couple-trend";
import { Field, ScaleInput } from "@/components/form/controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";

type Checkin = {
  author_id?: string;
  period_month: string;
  mood: number | null;
  communication_score: number | null;
};
type Couple = {
  match_id: string;
  other_name: string | null;
  is_couple: boolean;
  requested_by: string | null;
  checkins: Checkin[];
};

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

// Deterministic (no locale/timezone) so server and browser render identically.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FMT = (d: string) => {
  const [y, m] = d.slice(0, 7).split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
};

function toTrend(checkins: Checkin[]): TrendPoint[] {
  // Average each month across both partners' entries.
  const by = new Map<string, { m: number[]; c: number[] }>();
  for (const k of checkins) {
    const key = k.period_month;
    if (!by.has(key)) by.set(key, { m: [], c: [] });
    if (k.mood != null) by.get(key)!.m.push(k.mood);
    if (k.communication_score != null) by.get(key)!.c.push(k.communication_score);
  }
  return [...by.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month: MONTH_FMT(month),
      Mood: v.m.length ? +(v.m.reduce((x, y) => x + y, 0) / v.m.length).toFixed(1) : 0,
      Communication: v.c.length
        ? +(v.c.reduce((x, y) => x + y, 0) / v.c.length).toFixed(1)
        : 0,
    }));
}

export function CoupleClient({ meId, couples }: { meId: string; couples: Couple[] }) {
  if (couples.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
        When you and a match decide you&apos;re together, mark it here to unlock
        monthly check-ins. You&apos;ll see couples once you have mutual matches.
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {couples.map((c) => (
        <CoupleCard key={c.match_id} meId={meId} couple={c} />
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Premarital resources</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-muted-foreground">
          <p>• The Gottman Institute — free relationship articles &amp; the “36 questions”.</p>
          <p>• Premarital counselling checklists (money, family, kids, values).</p>
          <p>• India helplines: iCall 9152987821 · Vandrevala Foundation 1860-266-2345.</p>
          <p className="text-xs">Informational only — not a substitute for professional counselling.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function CoupleCard({ meId, couple }: { meId: string; couple: Couple }) {
  const supabase = createClient();
  const router = useRouter();
  const [mood, setMood] = useState<number | null>(null);
  const [comm, setComm] = useState<number | null>(null);
  const [goals, setGoals] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const iRequested = couple.requested_by === meId;
  const theyRequested = !!couple.requested_by && couple.requested_by !== meId;
  const doneThisMonth = couple.checkins.some(
    (k) => k.author_id === meId && k.period_month === thisMonth(),
  );

  // Both people must confirm (F16) — the RPC records a request, then confirms.
  async function markTogether() {
    const { data, error } = await supabase.rpc("request_couple", { p_match: couple.match_id });
    if (error) return setMsg(error.message);
    setMsg(
      data === "together"
        ? "You're officially together — check-ins unlocked. 💛"
        : `We've asked ${couple.other_name ?? "your partner"} to confirm.`,
    );
    router.refresh();
  }

  async function endCouple() {
    if (!confirm("Leave Couple Mode? Your check-in history stays private to you both.")) return;
    await supabase.rpc("end_couple", { p_match: couple.match_id });
    router.refresh();
  }

  async function submit() {
    setSaving(true);
    const { error } = await supabase.from("couple_checkins").upsert(
      {
        match_id: couple.match_id,
        author_id: meId,
        period_month: thisMonth(),
        mood,
        communication_score: comm,
        goals: goals || null,
        notes: notes || null,
      },
      { onConflict: "match_id,author_id,period_month" },
    );
    setSaving(false);
    if (error) return setMsg(error.message);
    setMood(null);
    setComm(null);
    setGoals("");
    setNotes("");
    setMsg("Check-in saved for this month.");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">
          You &amp; {couple.other_name ?? "your partner"}
        </CardTitle>
        {couple.is_couple ? (
          <div className="flex items-center gap-2">
            <Badge variant="success">
              <Heart className="mr-1 h-3 w-3" /> Together
            </Badge>
            <button
              type="button"
              onClick={endCouple}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              Leave
            </button>
          </div>
        ) : iRequested ? (
          <Badge variant="outline">Waiting for them to confirm</Badge>
        ) : (
          <Button size="sm" onClick={markTogether}>
            {theyRequested ? "Confirm we're together" : "We're together"}
          </Button>
        )}
      </CardHeader>

      {(msg || theyRequested) && (
        <CardContent className="pt-0">
          <p className="rounded-lg bg-accent/50 p-3 text-sm">
            {msg ??
              `${couple.other_name ?? "Your match"} says you're together — confirm to unlock check-ins. Couples leave discovery.`}
          </p>
        </CardContent>
      )}

      {couple.is_couple && (
        <CardContent className="space-y-5">
          <CoupleTrend data={toTrend(couple.checkins)} />

          <div className="space-y-4 rounded-lg border p-4">
            <p className="text-sm font-medium">
              This month&apos;s check-in{" "}
              {doneThisMonth && (
                <span className="font-normal text-muted-foreground">(done — saving again updates it)</span>
              )}
            </p>
            <Field label="How has your mood in the relationship been?">
              <ScaleInput value={mood} onChange={setMood} lowLabel="Low" highLabel="Great" />
            </Field>
            <Field label="How has your communication been?">
              <ScaleInput value={comm} onChange={setComm} lowLabel="Hard" highLabel="Easy" />
            </Field>
            <Field label="A shared goal for next month" optional>
              <Textarea value={goals} onChange={(e) => setGoals(e.target.value)} rows={2} />
            </Field>
            <Field label="A note for both of you (your partner can read it)" optional>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
            <Button onClick={submit} disabled={saving || (mood == null && comm == null)}>
              {saving ? "Saving…" : "Save check-in"}
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
