"use client";

import { BadgeCheck, Camera, Clock, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

/** Take a selfie → compared with your main photo → "Verified" badge. */
export function SelfieVerify({
  userId,
  status,
}: {
  userId: string;
  status: "verified" | "pending" | "rejected" | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(status);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const path = `${userId}/verify/${crypto.randomUUID()}.jpg`;
      const { error: up } = await supabase.storage.from("photos").upload(path, file, { upsert: false });
      if (up) throw up;
      const res = await fetch("/api/verify/selfie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selfie_path: path }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Verification failed.");
      setState(data.status);
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  if (state === "verified") {
    return (
      <p className="flex items-center gap-2 text-sm">
        <BadgeCheck className="h-5 w-5 text-sky-500" /> Your selfie is verified — your card shows a blue tick.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {state === "pending" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Clock className="h-4 w-4" /> Your selfie is being reviewed. This usually takes under a day.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {state === "rejected"
              ? "We couldn't match your last selfie to your photos. Try again in good light, facing the camera."
              : "Take a quick selfie — we compare it with your main photo to show others you're real. Your selfie is never shown."}
          </p>
          <Button onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {busy ? "Checking…" : "Verify with a selfie"}
          </Button>
        </>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
