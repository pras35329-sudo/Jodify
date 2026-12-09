"use client";

import { BadgeCheck, Camera, Clock, FileCheck2, Loader2, ShieldCheck, Upload, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

export type VerifyStatus = "none" | "pending" | "verified" | "rejected";

/**
 * Manual identity verification: the user uploads their Aadhaar document + a
 * selfie, which an admin reviews and approves or rejects. Nothing is checked
 * automatically. On approval, chat and calls unlock. The files go straight to
 * the server route; nothing is stored in the browser.
 */
export function AadhaarVerify({
  status,
  rejectReason,
  hasBasics,
}: {
  status: VerifyStatus;
  rejectReason?: string | null;
  hasBasics: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"consent" | "upload">("consent");
  const [consent, setConsent] = useState(false);
  const [doc, setDoc] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const docInput = useRef<HTMLInputElement>(null);
  const selfieInput = useRef<HTMLInputElement>(null);

  // --- Verified -------------------------------------------------------------
  if (status === "verified") {
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <BadgeCheck className="mx-auto h-10 w-10 text-emerald-500" />
        <h2 className="mt-2 text-lg font-semibold">You&apos;re verified</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          An admin confirmed your identity. Chatting and video calls are unlocked.
        </p>
        <Button className="mt-4" onClick={() => router.push("/matches")}>
          See your matches
        </Button>
      </div>
    );
  }

  // --- Pending review (either already pending, or just submitted) -----------
  if (status === "pending" || submitted) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <Clock className="mx-auto h-10 w-10 text-amber-500" />
        <h2 className="mt-2 text-lg font-semibold">Under review</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Thanks! Our team is reviewing your Aadhaar and selfie. You&apos;ll be able to chat and
          call once you&apos;re approved — usually within a day. You can close this page.
        </p>
        <Button variant="outline" className="mt-4" onClick={() => router.refresh()}>
          Refresh status
        </Button>
      </div>
    );
  }

  async function submit() {
    if (!doc || !selfie) {
      setError("Add both your Aadhaar document and a selfie.");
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
      if (res.ok && data.status === "pending") {
        setSubmitted(true);
        router.refresh();
        return;
      }
      setError(data.message ?? data.error ?? "We couldn't submit that. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  // --- Consent --------------------------------------------------------------
  if (step === "consent") {
    return (
      <div className="space-y-4">
        {status === "rejected" && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
            <span className="flex items-center gap-1.5 font-medium">
              <XCircle className="h-4 w-4" /> Your previous submission was rejected
            </span>
            {rejectReason && <p className="mt-1">Reason: {rejectReason}</p>}
            <p className="mt-1">Please re-upload a clear Aadhaar document and selfie below.</p>
          </div>
        )}
        {!hasBasics && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Add your full name and date of birth to your profile first — the admin checks they match your Aadhaar.
          </div>
        )}
        <div className="rounded-xl border bg-card p-5">
          <ShieldCheck className="h-8 w-8 text-primary" />
          <h2 className="mt-2 font-semibold">Before you start</h2>
          <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
            <li>• You&apos;ll upload a photo/PDF of your Aadhaar and a selfie of yourself.</li>
            <li>• An admin reviews them to confirm you are a real adult and who you say you are.</li>
            <li>• Only our admin can see the document, and it is deleted once reviewed.</li>
            <li>• Use a <strong>masked e-Aadhaar</strong> (it shows only the last 4 digits).</li>
          </ul>
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree to share my Aadhaar and selfie for a one-time identity review.</span>
          </label>
        </div>
        <Button disabled={!consent || !hasBasics} onClick={() => setStep("upload")}>
          Continue
        </Button>
      </div>
    );
  }

  // --- Upload ---------------------------------------------------------------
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
        <h2 className="font-semibold">2. Take a selfie</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Face the camera in good light. The admin compares it with your Aadhaar photo. Your selfie is never shown to others.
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
          {busy ? "Submitting…" : "Submit for review"}
        </Button>
      </div>
    </div>
  );
}
