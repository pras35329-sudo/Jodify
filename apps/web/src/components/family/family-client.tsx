"use client";

import { Copy, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

type Person = { id: string; name: string | null };
type Suggestion = {
  id: string;
  guardian_name: string | null;
  candidate_id: string;
  candidate_name: string | null;
  candidate_city: string | null;
  note: string | null;
};
type Candidate = {
  id: string;
  display_name: string | null;
  city: string | null;
  profession: string | null;
  age: number | null;
};

export function FamilyClient({
  meId,
  guardians,
  members,
  suggestions,
}: {
  meId: string;
  guardians: Person[];
  members: Person[];
  suggestions: Suggestion[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [redeemCode, setRedeemCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function invite() {
    setError(null);
    const { data, error } = await supabase.rpc("create_family_invite");
    if (error) return setError(error.message);
    setCode(data as string);
  }

  async function redeem() {
    setError(null);
    setMsg(null);
    const { error } = await supabase.rpc("redeem_family_invite", { p_code: redeemCode.trim() });
    if (error) return setError(error.message);
    setRedeemCode("");
    setMsg("Linked! You can now suggest profiles.");
    router.refresh();
  }

  async function revoke(guardianId: string) {
    await supabase
      .from("family_links")
      .update({ status: "revoked" })
      .eq("guardian_id", guardianId)
      .eq("member_id", meId);
    router.refresh();
  }

  async function accept(s: Suggestion) {
    await supabase.rpc("register_like", { p_target: s.candidate_id });
    await supabase.from("family_suggestions").update({ status: "accepted" }).eq("id", s.id);
    router.refresh();
  }
  async function dismiss(s: Suggestion) {
    await supabase.from("family_suggestions").update({ status: "dismissed" }).eq("id", s.id);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {msg && <p className="rounded-lg border bg-card p-3 text-sm text-emerald-600">{msg}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* Member: invite a guardian */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invite a parent or guardian</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            They can <strong>suggest</strong> profiles — only you can like or chat, and
            they can never see your conversations. You can revoke access anytime.
          </p>
          <Button onClick={invite} size="sm">
            <UserPlus className="h-4 w-4" /> Generate invite code
          </Button>
          {code && (
            <div className="flex items-center gap-2 rounded-lg border bg-secondary/40 p-3">
              <code className="text-lg font-bold tracking-widest">{code}</code>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => navigator.clipboard?.writeText(code)}
                aria-label="Copy"
              >
                <Copy className="h-4 w-4" />
              </Button>
              <span className="text-xs text-muted-foreground">Share this with your guardian.</span>
            </div>
          )}

          {guardians.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-sm font-medium">Your guardians</p>
              {guardians.map((g) => (
                <div key={g.id} className="flex items-center justify-between rounded-lg border p-2 text-sm">
                  <span>{g.name ?? "Guardian"}</span>
                  <Button size="sm" variant="ghost" onClick={() => revoke(g.id)}>
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Member: suggestions received */}
      {suggestions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Suggestions for you</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {suggestions.map((s) => (
              <div key={s.id} className="rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{s.candidate_name ?? "Someone"}</p>
                  {s.candidate_city && <Badge variant="secondary">{s.candidate_city}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  Suggested by {s.guardian_name ?? "your guardian"}
                  {s.note ? ` — “${s.note}”` : ""}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={() => accept(s)}>
                    Like
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => dismiss(s)}>
                    Not for me
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Guardian: link + suggest */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Guiding someone?</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Enter the invite code they shared with you.
          </p>
          <div className="flex gap-2">
            <Input
              placeholder="ABCD1234"
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value)}
              className="max-w-[12rem] tracking-widest"
            />
            <Button onClick={redeem} disabled={!redeemCode.trim()}>
              Link
            </Button>
          </div>

          {members.map((m) => (
            <GuardianSuggest key={m.id} member={m} meId={meId} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function GuardianSuggest({ member, meId }: { member: Person; meId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [done, setDone] = useState<Set<string>>(new Set());

  async function load() {
    setOpen(true);
    if (candidates.length) return;
    setLoading(true);
    const res = await fetch(`/api/family/candidates?member_id=${member.id}`);
    const data = await res.json();
    setCandidates(data.candidates ?? []);
    setLoading(false);
  }

  async function suggest(c: Candidate) {
    await supabase.from("family_suggestions").insert({
      guardian_id: meId,
      member_id: member.id,
      candidate_id: c.id,
    });
    setDone((prev) => new Set(prev).add(c.id));
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Users className="h-4 w-4" /> {member.name ?? "Member"}
        </span>
        <Button size="sm" variant="outline" onClick={load}>
          Suggest profiles
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          {loading && <p className="text-sm text-muted-foreground">Finding matches…</p>}
          {!loading && candidates.length === 0 && (
            <p className="text-sm text-muted-foreground">No candidates available right now.</p>
          )}
          {candidates.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded border p-2 text-sm">
              <span>
                {c.display_name ?? "Someone"}
                {c.age != null && <span className="text-muted-foreground"> · {c.age}</span>}
                {c.city && <span className="text-muted-foreground"> · {c.city}</span>}
              </span>
              <Button
                size="sm"
                variant={done.has(c.id) ? "ghost" : "default"}
                onClick={() => suggest(c)}
                disabled={done.has(c.id)}
              >
                {done.has(c.id) ? "Suggested" : "Suggest"}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
