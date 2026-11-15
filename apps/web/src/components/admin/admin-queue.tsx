"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

type Item = {
  id: string;
  target_type: string;
  label: string;
  score: number | null;
  status: string;
  created_at: string;
  payload: any;
};

export function AdminQueue({ initial }: { initial: Item[] }) {
  const supabase = createClient();
  const [items, setItems] = useState<Item[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, status: "approved" | "rejected" | "escalated") {
    setBusy(id);
    const { error } = await supabase
      .from("moderation_queue")
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq("id", id);
    setBusy(null);
    if (!error) setItems((prev) => prev.filter((i) => i.id !== id));
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
        The moderation queue is clear. 🎉
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((it) => (
        <Card key={it.id}>
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2">
              <Badge variant={it.label === "dowry" ? "warning" : "default"}>{it.label}</Badge>
              <span className="text-xs text-muted-foreground">{it.target_type}</span>
              {it.score != null && (
                <span className="text-xs text-muted-foreground">score {it.score}</span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {new Date(it.created_at).toLocaleString()}
              </span>
            </div>
            {it.payload?.dowry?.keywords?.length > 0 && (
              <p className="text-xs text-muted-foreground">
                matched: {it.payload.dowry.keywords.join(", ")}
              </p>
            )}
            {it.payload?.scam?.matched?.length > 0 && (
              <p className="text-xs text-muted-foreground">
                scam signals: {it.payload.scam.matched.join(", ")}
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={() => act(it.id, "approved")} disabled={busy === it.id}>
                Dismiss
              </Button>
              <Button size="sm" variant="destructive" onClick={() => act(it.id, "rejected")} disabled={busy === it.id}>
                Action &amp; remove
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act(it.id, "escalated")} disabled={busy === it.id}>
                Escalate
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
