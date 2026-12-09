"use client";

import { BadgeCheck, Camera, FileCheck2, Loader2, ShieldCheck, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

type Step = "consent" | "upload" | "done";

/**
 * Aadhaar verification flow: consent → upload Aadhaar + live selfie → result.
 * The files go straight to the server route; nothing Aadhaar-related is stored
 * in the browser. On success, chat and calls unlock.
 */
export function AadhaarVerify({ verified, hasBasics }: { verified: boolean; hasBasics: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(verified ? "done" : "consent");
  const [consent, setConsent] = useState(false);
  const [doc, setDoc] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const selfieInput = useRef<HTMLInputElement>(null);

  if (verified || step === "done") {
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <BadgeCheck className="mx-auto h-10 w-10 text-emerald-500" />
        <h2 className="mt-2 text-lg font-semibold">You&apos;re verified</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Chatting and video calls are unlocked. Your Aadhaar details are deleted within 24 hours.
        </p>
        <Button className="mt-4" onClick={() => router.push("/matches")}>
          See your matches
        </Button>
      </div>
    );
  }

  async function submit() {
    if (!doc || !selfie) {
      setError("Add both your Aadhaar and a selfie.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("doc", doc);
      fd.append("selfie", selfie);
      const res = await fetch("/api/verify/aadhaar", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.status === "verified") {
        setStep("done");
        router.refresh();
        return;
      }
      setError(data.message ?? data.error ?? "We couldn't verify you. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "consent") {
    return (
      <div className="space-y-4">
        {!hasBasics && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Add your full name and date of birth to your profile first — we match them against your Aadhaar.
          </div>
        )}
        <div className="rounded-xl border bg-card p-5">
          <ShieldCheck className="h-8 w-8 text-primary" />
          <h2 className="mt-2 font-semibold">Before you start</h2>
          <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
            <li>• We read your name, date of birth, gender, photo and the last 4 digits from your Aadhaar&apos;s secure QR.</li>
            <li>• We use it only to confirm you are a real adult and who you say you are.</li>
            <li>• Only our admin can see the document, and <strong>everything is deleted within 24 hours</strong>.</li>
            <li>• We never store your Aadhaar number. We keep only a one-way code so the same Aadhaar can&apos;t make two accounts.</li>
            <li>• Use a <strong>masked e-Aadhaar</strong> (it shows only the last 4 digits).</li>
          </ul>
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree to share my Aadhaar for this one-time check, and understand it is deleted within 24 hours.</span>
          </label>
        </div>
        <Button disabled={!consent || !hasBasics} onClick={() => setStep("upload")}>
          Continue
        </Button>
      </div>
    );
  }

  // step === "upload"
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">1. Upload your Aadhaar</h2>
        <p className="mt-1 text-sm text-muted-foreground">A clear photo or the PDF of your masked e-Aadhaar (max 5 MB).</p>
        <Button variant="outline" className="mt-3" onClick={() => docInput.current?.click()}>
          {doc ? <FileCheck2 className="h-4 w-4 text-emerald-500" /> : <Upload className="h-4 w-4" />}
          {doc ? doc.name.slice(0, 28) : "Choose Aadhaar file"}
        </Button>
        <input
          ref={docInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => setDoc(e.target.files?.[0] ?? null)}
        />
      </div>

      <div className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">2. Take a live selfie</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Face the camera in good light. We match it with your Aadhaar photo. Your selfie is never shown to others.
        </p>
        <Button variant="outline" className="mt-3" onClick={() => selfieInput.current?.click()}>
          {selfie ? <FileCheck2 className="h-4 w-4 text-emerald-500" /> : <Camera className="h-4 w-4" />}
          {selfie ? "Selfie added" : "Take selfie"}
        </Button>
        <input
          ref={selfieInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="user"
          className="hidden"
          onChange={(e) => setSelfie(e.target.files?.[0] ?? null)}
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setStep("consent")} disabled={busy}>
          Back
        </Button>
        <Button onClick={submit} disabled={busy || !doc || !selfie}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {busy ? "Verifying…" : "Verify me"}
        </Button>
      </div>
    </div>
  );
}
