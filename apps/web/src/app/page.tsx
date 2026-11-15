import Link from "next/link";
import {
  AlertTriangle,
  HeartHandshake,
  IndianRupee,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const BARRIERS = [
  {
    icon: IndianRupee,
    cause: "Cost & dowry pressure",
    help: "Financial compatibility, a public no-dowry pledge, and an AI that flags dowry demands in chat.",
    tags: ["F3", "F4"],
  },
  {
    icon: Users,
    cause: "Family pressure",
    help: "Family Mode lets relatives suggest — never control — and an AI helper for respectful conversations.",
    tags: ["F7", "F8"],
  },
  {
    icon: AlertTriangle,
    cause: "Unequal gender roles",
    help: "A Life Blueprint surfaces alignments and mismatches on chores, careers and finances before you match.",
    tags: ["F2"],
  },
  {
    icon: Sparkles,
    cause: "Fear of the wrong partner",
    help: "A Future Together Simulator and conflict-style matching start honest conversations early.",
    tags: ["F1", "F12"],
  },
  {
    icon: Timer,
    cause: "App burnout",
    help: "Five curated, explained matches a day — no infinite swiping — with polite, anti-ghosting closure.",
    tags: ["F9", "F10"],
  },
  {
    icon: ShieldCheck,
    cause: "Safety & exclusion",
    help: "A trust & safety suite, plus inclusive-by-default design, discreet mode, and an LGBTQ+ rights guide.",
    tags: ["F13", "F15"],
  },
];

const PRINCIPLES = [
  ["Inclusive by default", "All genders and orientations. No bride/groom toggles."],
  ["Privacy & safety first", "Discreet mode, photo blur, strong moderation."],
  ["Explainable & fair", "Every match says why. Caste, religion and skin tone never rank you."],
  ["Slow & intentional", "Quality over endless swiping."],
];

export default function Home() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-secondary/40 to-background">
      {/* Header */}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <span className="text-lg font-bold">Jodify</span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <Badge variant="secondary" className="mb-4">
          Final-year research project · free tools only
        </Badge>
        <h1 className="text-balance text-5xl font-bold tracking-tight sm:text-6xl">
          A kinder way to find a life partner
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-balance text-lg text-muted-foreground">
          Jodify never pressures anyone to marry — staying single is valid. It removes
          the real barriers that make people hesitate, for those who want a partner on
          their own terms and timeline.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg">
            <Link href="/login">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/survey">Take the research survey</Link>
          </Button>
        </div>
      </section>

      {/* Problem → Causes → How Jodify helps */}
      <section className="mx-auto max-w-5xl px-4 py-12">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-bold">Why a generation hesitates — and how Jodify helps</h2>
          <p className="mt-2 text-muted-foreground">
            Every feature maps to a documented reason people put off marriage.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BARRIERS.map((b) => (
            <div key={b.cause} className="rounded-xl border bg-card p-5 text-left shadow-sm">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <b.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{b.cause}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{b.help}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {b.tags.map((t) => (
                  <Badge key={t} variant="secondary">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Principles */}
      <section className="mx-auto max-w-5xl px-4 py-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map(([title, body]) => (
            <div key={title} className="rounded-xl border bg-card p-5">
              <HeartHandshake className="mb-2 h-5 w-5 text-primary" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mx-auto max-w-5xl px-4 py-12">
        <div className="flex flex-col items-center gap-3 border-t pt-8 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <span>Jodify — an academic demo. Not a commercial product.</span>
          <div className="flex gap-4">
            <Link href="/survey" className="hover:text-foreground">
              Research survey
            </Link>
            <Link href="/rights" className="hover:text-foreground">
              LGBTQ+ rights
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
