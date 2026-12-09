"use client";

import { useState } from "react";

import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Item = {
  id: string;
  target_type: string;
  label: string;
  score: number | null;
  status: string;
  created_at: string;
  payload: any;
  message_body?: string | null;
  image_url?: string | null;
  selfie_url?: string | null;
  profile_url?: string | null;
  user_name?: string | null;
  user_paused?: boolean;
};

type Action = "dismiss" | "remove_content" | "pause_user" | "approve_verification" | "reject_verification";

function kindOf(it: Item) {
  if (it.payload?.source === "selfie_verification") return "verification";
  if (it.payload?.source === "user_report") return "report";
  return it.target_type;
}

export function AdminQueue({ initial }: { initial: Item[] }) {
  const [items, setItems] = useState<Item[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(it: Item, action: Action) {
    setBusy(it.id);
    setError(null);
    const res = await fetch("/api/admin/moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: it.id, action }),
    });
    setBusy(null);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Action failed");
    // Pausing keeps the item so the moderator can still dismiss/remove it.
    if (action === "pause_user") {
      setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, user_paused: true } : x)));
    } else {
      setItems((prev) => prev.filter((x) => x.id !== it.id));
    }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">
        The moderation queue is clear. 🎉
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {items.map((it) => {
        const kind = kindOf(it);
        const disabled = busy === it.id;
        return (
          <Card key={it.id} className="rounded-2xl">
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={it.label === "dowry" || it.label === "nsfw" ? "warning" : "default"}>
                  {kind === "verification" ? "selfie verification" : it.label}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {kind === "report" ? `user report · ${it.payload?.reason}` : it.target_type}
                </span>
                {it.score != null && <span className="text-xs text-muted-foreground">score {it.score}</span>}
                <LocalTime iso={it.created_at} kind="datetime" className="ml-auto text-xs text-muted-foreground" />
              </div>

              <p className="text-sm">
                <span className="text-muted-foreground">User: </span>
                {it.user_name ?? "Unknown"}
                {it.user_paused && <Badge variant="outline" className="ml-2">Paused</Badge>}
              </p>

              {it.message_body && (
                <blockquote className="rounded-lg border-l-4 border-amber-500 bg-secondary/50 px-3 py-2 text-sm">
                  {it.message_body}
                </blockquote>
              )}
              {it.payload?.details && <p className="text-sm text-muted-foreground">Reporter says: {it.payload.details}</p>}
              {it.payload?.dowry?.keywords?.length > 0 && (
                <p className="text-xs text-muted-foreground">matched: {it.payload.dowry.keywords.join(", ")}</p>
              )}
              {it.payload?.scam?.matched?.length > 0 && (
                <p className="text-xs text-muted-foreground">scam signals: {it.payload.scam.matched.join(", ")}</p>
              )}

              {it.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.image_url} alt="Flagged upload" className="h-48 w-48 rounded-lg object-cover blur-md transition hover:blur-none" />
              )}
              {kind === "verification" && (
                <div className="grid max-w-md grid-cols-2 gap-3">
                  {[["Selfie", it.selfie_url], ["Main photo", it.profile_url]].map(([label, url]) => (
                    <figure key={label as string} className="space-y-1">
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={url as string} alt={label as string} className="aspect-square w-full rounded-lg object-cover" />
                      ) : (
                        <div className="aspect-square w-full rounded-lg bg-secondary" />
                      )}
                      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
                    </figure>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {kind === "verification" ? (
                  <>
                    <Button size="sm" onClick={() => act(it, "approve_verification")} disabled={disabled}>
                      Same person — verify
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => act(it, "reject_verification")} disabled={disabled}>
                      Reject
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="outline" onClick={() => act(it, "dismiss")} disabled={disabled}>
                      {kind === "image" ? "Photo is fine" : "Dismiss"}
                    </Button>
                    {(it.target_type === "message" || it.target_type === "image") && (
                      <Button size="sm" variant="destructive" onClick={() => act(it, "remove_content")} disabled={disabled}>
                        Remove {it.target_type === "image" ? "photo" : "message"}
                      </Button>
                    )}
                    {!it.user_paused && (
                      <Button size="sm" variant="ghost" onClick={() => act(it, "pause_user")} disabled={disabled}>
                        Pause user
                      </Button>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
