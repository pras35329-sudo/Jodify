"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";

type ActiveSanction = { id: string; kind: string; reason: string | null };

/** Admin action buttons for one user. Every action asks for a reason. */
export function UserActions({
  userId,
  verified,
  activeSanction,
}: {
  userId: string;
  verified: boolean;
  activeSanction: ActiveSanction | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(label: string, body: Record<string, unknown>, confirmReason = true) {
    let reason = "";
    if (confirmReason) {
      reason = window.prompt(`Reason for "${label}":`, "") ?? "";
      if (reason === null) return;
    }
    setBusy(label);
    setError(null);
    try {
      const res = await fetch("/api/admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Action failed");
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {activeSanction && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/40">
          <p className="text-sm font-medium">
            Active {activeSanction.kind === "permanent" ? "permanent ban" : "temporary suspension"}
          </p>
          {activeSanction.reason && <p className="mt-1 text-sm text-muted-foreground">{activeSanction.reason}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => run("Unblock", { action: "review_sanction", sanction_id: activeSanction.id, permanent: false })}
            >
              {busy === "Unblock" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Unblock
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!!busy}
              onClick={() => run("Ban permanently", { action: "review_sanction", sanction_id: activeSanction.id, permanent: true })}
            >
              Ban permanently
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {verified && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={() => run("Revoke verification", { action: "revoke_verification", user_id: userId })}
          >
            Revoke verification
          </Button>
        )}
        {!activeSanction && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => run("Suspend", { action: "create_sanction", user_id: userId, permanent: false })}
            >
              Suspend (pending review)
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!!busy}
              onClick={() => run("Ban permanently", { action: "create_sanction", user_id: userId, permanent: true })}
            >
              Ban permanently
            </Button>
          </>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
