"use client";

import { Download, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

/** Data rights (India DPDP Act 2023): download everything, or delete it all. */
export function AccountActions() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/account/delete", { method: "POST" });
    if (!res.ok) {
      setBusy(false);
      return setError((await res.json().catch(() => ({}))).error ?? "Could not delete your account.");
    }
    await createClient().auth.signOut();
    router.push("/?deleted=1");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <a href="/api/account/export" download>
            <Download className="h-4 w-4" /> Download my data
          </a>
        </Button>
        {!confirming && (
          <Button variant="outline" className="text-destructive" onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" /> Delete account
          </Button>
        )}
      </div>
      {confirming && (
        <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm">
            This permanently deletes your profile, photos, answers, matches and messages. It can&apos;t
            be undone. Type <span className="font-semibold">DELETE</span> to confirm.
          </p>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" aria-label="Type DELETE to confirm" />
          <div className="flex gap-2">
            <Button variant="destructive" disabled={typed !== "DELETE" || busy} onClick={remove}>
              {busy ? "Deleting…" : "Delete everything"}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
