import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  EyeOff,
  Heart,
  HeartHandshake,
  IndianRupee,
  Lock,
  MapPin,
  MessageCircleHeart,
  Scale,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const BARRIERS = [
  {
    icon: IndianRupee,
    cause: "Cost & dowry pressure",
    help: "Financial-compatibility matching, a public no-dowry pledge, and an AI that privately flags dowry demands in chat.",
  },
  {
    icon: Users,
    cause: "Family pressure",
    help: "Family Mode lets relatives suggest — never decide — plus an AI coach for respectful conversations at home.",
  },
  {
    icon: Scale,
    cause: "Unequal gender roles",
    help: "Your Life Blueprint compares careers, chores, money and caring for parents — before you ever match.",
  },
  {
    icon: Sparkles,
    cause: "Fear of the wrong partner",
    help: "Research-based conflict-style matching and a Future Together simulator start the honest conversations early.",
  },
  {
    icon: Timer,
    cause: "App burnout",
    help: "A few curated, explained matches a day. No infinite swiping, no ghosting — just kind, one-tap goodbyes.",
  },
  {
    icon: ShieldCheck,
    cause: "Unsafety & exclusion",
    help: "Moderated chats, selfie verification, photo blur and discreet mode — inclusive of every gender and orientation.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Tell us how you see life",
    text: "Values, how you handle disagreements, and your Life Blueprint — careers, home, money, kids, timeline. About 8 minutes.",
  },
  {
    n: "02",
    title: "Meet a few people a day",
    text: "Each match explains why, and is honest about what's worth discussing. Fairly ranked — caste, religion and looks never rank you.",
  },
  {
    n: "03",
    title: "Talk at your own pace",
    text: "Guided stages from light to future plans, prompts when you're stuck, and a respectful goodbye when it's not right.",
  },
];

const PRINCIPLES = [
  ["Staying single is valid", "We never push anyone to marry. We remove barriers for those who want to."],
  ["Inclusive by default", "All genders and orientations. No bride/groom toggles, ever."],
  ["Explainable & fair", "Every match says why. Exposure is shared fairly, not hoarded by a few."],
  ["Private by design", "You control what's seen. Download or delete your data anytime."],
];

function PreviewCard() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      {/* Floating proof chips */}
      <div
        className="absolute -left-6 top-24 z-20 hidden animate-float rounded-2xl border bg-card px-3 py-2 text-sm shadow-lift sm:flex sm:items-center sm:gap-2"
        style={{ ["--r" as any]: "-4deg" }}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
          <Check className="h-4 w-4" />
        </span>
        You both want kids
      </div>
      <div
        className="absolute -right-8 bottom-28 z-20 hidden animate-float rounded-2xl border bg-card px-3 py-2 text-sm shadow-lift [animation-delay:1.5s] sm:block"
        style={{ ["--r" as any]: "3deg" }}
      >
        <span className="font-semibold text-amber-600">Worth discussing:</span> relocation
      </div>

      <div className="absolute inset-0 -z-10 translate-x-5 translate-y-5 rotate-3 rounded-[2rem] bg-gradient-to-br from-gold/40 to-primary/30 blur-[1px]" />
      <div className="overflow-hidden rounded-[2rem] border bg-card shadow-lift">
        <div className="relative flex aspect-[4/4.2] items-end bg-gradient-to-br from-primary/70 via-primary/40 to-gold/50 p-5">
          <div className="absolute inset-0 bg-grain opacity-40" />
          <div className="absolute left-4 top-4 flex gap-1.5">
            <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shadow-sm">
              ✦ Likes you
            </span>
          </div>
          <span className="absolute right-4 top-4 rounded-full border border-white/30 bg-black/30 px-2.5 py-1 text-sm font-semibold text-white backdrop-blur">
            92% match
          </span>
          <div className="relative text-white">
            <p className="flex items-center gap-1.5 font-display text-3xl font-semibold">
              Ananya <span className="font-normal opacity-80">27</span>
              <BadgeCheck className="h-6 w-6 text-sky-200" />
            </p>
            <p className="flex items-center gap-1 text-sm opacity-90">
              <MapPin className="h-3.5 w-3.5" /> Pune · Product designer
            </p>
          </div>
        </div>
        <div className="space-y-3 p-5">
          <p className="rounded-2xl border border-primary/10 bg-gradient-to-br from-accent to-secondary/60 p-3.5 text-sm leading-relaxed">
            You matched because you both want to settle in Pune, love trekking, and agree on
            splitting chores equally.
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ["Life Blueprint", 91],
              ["Conflict style", 95],
            ].map(([label, v]) => (
              <div key={label as string}>
                <div className="mb-1 flex justify-between">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-semibold">{v}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${v}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <span className="flex h-11 flex-1 items-center justify-center rounded-xl border text-sm font-semibold">
              Pass
            </span>
            <span className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-glow">
              <Heart className="h-4 w-4 fill-current" /> Like back
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing({ searchParams }: { searchParams?: { deleted?: string } }) {
  return (
    <main className="min-h-dvh overflow-x-hidden bg-background">
      {searchParams?.deleted && (
        <div className="bg-foreground px-4 py-2 text-center text-sm text-background">
          Your account and data have been deleted. Take care — and thank you for trying Jodify.
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-transparent bg-background/70 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-glow">
              <Heart className="h-4 w-4 fill-current" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">Jodify</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
            <a href="#why" className="hover:text-foreground">Why Jodify</a>
            <a href="#how" className="hover:text-foreground">How it works</a>
            <Link href="/safety" className="hover:text-foreground">Safety</Link>
            <Link href="/observatory" className="hover:text-foreground">Research</Link>
          </nav>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/login">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative bg-aurora">
        <div className="absolute inset-0 bg-grain opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 md:grid-cols-[1.15fr_1fr] md:pt-20">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs font-semibold text-muted-foreground shadow-sm backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" />
              Slow, intentional matchmaking · research-led
            </span>
            <h1 className="mt-6 text-balance text-5xl leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              Marriage, <em className="text-gradient font-display italic">on your terms.</em>
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
              Jodify never pressures anyone to marry — staying single is valid. For those who do
              want a partner, it quietly removes what makes our generation hesitate: dowry and
              cost, family pressure, unequal roles, unsafe apps, and exclusion.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href="/login">
                  Start your profile <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#how">See how it works</a>
              </Button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {["No dowry, ever", "Every gender & orientation", "Every match explained", "Free"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-primary" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-fade-up [animation-delay:150ms]">
            <PreviewCard />
          </div>
        </div>
      </section>

      {/* Why */}
      <section id="why" className="scroll-mt-16 border-t bg-secondary/40">
        <div className="mx-auto max-w-6xl px-4 py-24">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">The problem</p>
            <h2 className="mt-3 text-balance text-4xl leading-tight sm:text-5xl">
              A generation isn&apos;t against love. It&apos;s against the barriers.
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Every feature in Jodify maps to a documented reason young people put off marriage.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BARRIERS.map((b, i) => (
              <div
                key={b.cause}
                className="group relative overflow-hidden rounded-3xl border bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <span className="absolute right-5 top-4 font-display text-5xl font-semibold text-foreground/[0.04]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <b.icon className="h-5 w-5" />
                </div>
                <h3 className="text-xl">{b.cause}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.help}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-16">
        <div className="mx-auto max-w-6xl px-4 py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">How it works</p>
            <h2 className="mt-3 text-balance text-4xl leading-tight sm:text-5xl">
              Fewer people. Better reasons. Real conversations.
            </h2>
          </div>
          <div className="relative mt-14 grid gap-6 md:grid-cols-3">
            <div className="absolute left-0 right-0 top-8 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block" />
            {STEPS.map((s) => (
              <div key={s.n} className="relative">
                <span className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border bg-card font-display text-2xl font-semibold text-primary shadow-soft">
                  {s.n}
                </span>
                <h3 className="mt-5 text-2xl">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="px-4">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] bg-[hsl(330_25%_11%)] px-6 py-16 text-[hsl(30_30%_95%)] sm:px-12">
          <div className="absolute inset-0 bg-aurora opacity-70" />
          <div className="relative grid gap-10 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <HeartHandshake className="h-10 w-10 text-gold" />
              <h2 className="mt-4 text-balance text-4xl leading-tight">What we believe</h2>
              <p className="mt-3 text-[hsl(30_20%_75%)]">
                Built as a final-year research project with free, open tools — and the same care
                you&apos;d want from anyone helping you find a life partner.
              </p>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              {PRINCIPLES.map(([title, body]) => (
                <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur">
                  <h3 className="text-lg text-white">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[hsl(30_20%_75%)]">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Safety & inclusion */}
      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-24 md:grid-cols-2">
        <div className="rounded-3xl border bg-card p-8 shadow-soft">
          <ShieldCheck className="h-8 w-8 text-primary" />
          <h3 className="mt-4 text-3xl">Safe by default</h3>
          <ul className="mt-5 space-y-3 text-sm">
            {[
              [MessageCircleHeart, "Every message screened for dowry demands, scams and abuse"],
              [BadgeCheck, "Selfie verification for a trusted blue tick"],
              [Lock, "Blur photos until you both say yes"],
              [EyeOff, "Hide from your city, your office or your college"],
            ].map(([Icon, t]) => {
              const I = Icon as typeof Lock;
              return (
                <li key={t as string} className="flex items-start gap-3">
                  <I className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{t as string}</span>
                </li>
              );
            })}
          </ul>
          <Link href="/safety" className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            Visit the Safety Centre <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="rounded-3xl border bg-gradient-to-br from-accent via-card to-secondary p-8 shadow-soft">
          <span className="text-3xl" aria-hidden>🏳️‍🌈</span>
          <h3 className="mt-4 text-3xl">Love is love here</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Seven gender identities, every orientation, and a &ldquo;Life partnership&rdquo; intent.
            Your orientation and gender history stay private unless you choose to share them —
            and discreet mode means only people you like can see you.
          </p>
          <Link href="/rights" className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            Read the LGBTQ+ rights guide <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Research CTA */}
      <section className="border-y bg-secondary/40">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl">Why do you hesitate?</h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Help our research — a 3-minute anonymous survey. No account needed. Results power
              the Marriage Attitudes Lab.
            </p>
          </div>
          <Button asChild size="lg" variant="outline">
            <Link href="/survey">Take the survey</Link>
          </Button>
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 py-24 text-center">
        <h2 className="mx-auto max-w-2xl text-balance text-4xl leading-tight sm:text-5xl">
          Ready when <em className="text-gradient italic">you</em> are.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-muted-foreground">
          No pressure, no swiping marathons. A few thoughtful people, every day.
        </p>
        <Button asChild size="lg" className="mt-8">
          <Link href="/login">
            Create your free profile <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-10 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <span className="flex items-center gap-2">
            <Heart className="h-4 w-4 fill-primary text-primary" />
            Jodify — an academic research demo. Not a commercial product.
          </span>
          <nav className="flex flex-wrap justify-center gap-5">
            <Link href="/safety" className="hover:text-foreground">Safety</Link>
            <Link href="/rights" className="hover:text-foreground">LGBTQ+ rights</Link>
            <Link href="/survey" className="hover:text-foreground">Research survey</Link>
            <Link href="/observatory" className="hover:text-foreground">Observatory</Link>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
