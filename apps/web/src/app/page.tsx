import Link from "next/link";
import { HeartHandshake, ShieldCheck, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Phase 1 placeholder landing page.
 * The real story-driven landing (Problem → Causes → How Jodify helps)
 * is built in Phase 13. This just confirms the foundation runs.
 */
export default function Home() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-secondary/40 to-background">
      <div className="container flex min-h-dvh flex-col items-center justify-center gap-8 py-16 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-sm text-muted-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          Final-year research project · free tools only
        </span>

        <div className="space-y-4">
          <h1 className="text-balance text-5xl font-bold tracking-tight sm:text-6xl">
            Jodify
          </h1>
          <p className="mx-auto max-w-2xl text-balance text-lg text-muted-foreground">
            An inclusive, AI-powered platform that removes the real barriers to
            finding a life partner — for those who want one, on their own terms
            and timeline.
          </p>
        </div>

        <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-3">
          <Feature
            icon={<HeartHandshake className="h-5 w-5" />}
            title="Inclusive by default"
            body="All genders and orientations. No bride/groom toggles."
          />
          <Feature
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Privacy & safety first"
            body="Discreet mode, photo blur, strong trust & safety suite."
          />
          <Feature
            icon={<Sparkles className="h-5 w-5" />}
            title="Explainable matches"
            body="Every match tells you why — slow, intentional, fair."
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg">
            <Link href="/login">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/survey">Take the research survey</Link>
          </Button>
        </div>

        <p className="rounded-lg border bg-card px-4 py-2 text-sm text-muted-foreground">
          ✅ Phase 12 — Marriage Attitudes Lab (survey, personas, topics).
        </p>
      </div>
    </main>
  );
}

function Feature({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-5 text-left shadow-sm">
      <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {icon}
      </div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
