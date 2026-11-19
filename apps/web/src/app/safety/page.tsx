import {
  AlertTriangle,
  BadgeCheck,
  EyeOff,
  Flag,
  HandCoins,
  Lock,
  MessageSquareWarning,
  Phone,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";

export const metadata = {
  title: "Safety Centre — Jodify",
  description: "How Jodify protects you, red flags to watch for, and where to get help in India.",
};

const PROTECTIONS = [
  { icon: MessageSquareWarning, title: "Every message is screened", text: "An AI checks chat messages for dowry demands, scams and abuse. If something's flagged, only you see a private warning — with a one-tap report." },
  { icon: HandCoins, title: "Anti-dowry by design", text: "Dowry and “gift” demands are detected in English and Hinglish. Take the no-dowry pledge to show it on your card." },
  { icon: BadgeCheck, title: "Selfie verification", text: "A blue tick means that person's selfie matched their photos. Verified profiles are more trustworthy — not guaranteed safe." },
  { icon: Lock, title: "Photo blur & discreet mode", text: "Hide your photos until you both like each other, or only be visible to people you've liked first." },
  { icon: EyeOff, title: "Hide from people you know", text: "Hide your profile from your city or your company / college. Gender history and orientation stay private unless you opt in." },
  { icon: Flag, title: "Report & block, any time", text: "Reports go straight to our moderators. Three separate reports pause a profile until it's reviewed." },
];

const RED_FLAGS = [
  "Asks for money, a loan, gift cards or crypto — for any reason, however urgent the story.",
  "Mentions dowry, “gifts for the family”, a car, gold or cash as a condition.",
  "Pushes you to move to WhatsApp or Telegram within the first few messages.",
  "Won't video call, or their photos look professionally shot / like a model.",
  "Love-bombing: intense declarations very early, then pressure to decide fast.",
  "Asks for intimate photos, OTPs, Aadhaar / PAN details or bank information.",
];

const MEETING = [
  "Video call first. It's the simplest way to know someone is who they say they are.",
  "Meet somewhere public and busy, and get there and back on your own.",
  "Tell a friend where you're going, and share your live location.",
  "Stay in control of your drink, your phone and your plans. Leave whenever you like.",
  "Trust your instincts. You never owe anyone a second meeting — or an explanation.",
];

const HELPLINES = [
  { name: "Emergency (police, fire, ambulance)", number: "112" },
  { name: "Women Helpline", number: "181" },
  { name: "National Cyber Crime Helpline (online fraud)", number: "1930", link: "https://cybercrime.gov.in" },
  { name: "Tele-MANAS — free mental health support (24×7)", number: "14416" },
  { name: "iCall — counselling by TISS", number: "9152987821" },
];

export default function SafetyPage() {
  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <Link href="/" className="font-bold tracking-tight">
            Jodify
          </Link>
          <Link href="/account" className="text-sm text-muted-foreground hover:text-foreground">
            Back to app
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-10 px-4 py-10">
        <header className="space-y-3 text-center">
          <ShieldCheck className="mx-auto h-12 w-12 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Safety Centre</h1>
          <p className="mx-auto max-w-2xl text-muted-foreground">
            Feeling safe is the first barrier to remove. Here&apos;s how Jodify protects you, the red
            flags to watch for, and where to get help.
          </p>
        </header>

        <section>
          <h2 className="mb-4 text-xl font-semibold">How we protect you</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {PROTECTIONS.map((p) => (
              <div key={p.title} className="flex gap-3 rounded-2xl border bg-card p-4 shadow-sm">
                <p.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <p className="font-medium">{p.title}</p>
                  <p className="text-sm text-muted-foreground">{p.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <AlertTriangle className="h-5 w-5 text-amber-600" /> Red flags
            </h2>
            <ul className="space-y-2 text-sm">
              {RED_FLAGS.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className="text-amber-600">•</span>
                  {r}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Users className="h-5 w-5 text-primary" /> Meeting in person
            </h2>
            <ul className="space-y-2 text-sm">
              {MEETING.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className="text-primary">•</span>
                  {r}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-2 text-lg font-semibold">Dowry is illegal in India</h2>
          <p className="text-sm text-muted-foreground">
            The Dowry Prohibition Act, 1961 makes giving, taking or demanding dowry a punishable
            offence. If someone on Jodify asks for dowry or &ldquo;gifts&rdquo; as a condition of
            marriage, report them in the chat — and you can contact the Women Helpline (181) or the
            police (112). This page is general information, not legal advice.
          </p>
        </section>

        <section>
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
            <Phone className="h-5 w-5 text-primary" /> Get help now (India)
          </h2>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {HELPLINES.map((h) => (
              <li key={h.number} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span className="text-sm">{h.name}</span>
                <span className="flex items-center gap-3">
                  {h.link && (
                    <a href={h.link} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                      Report online
                    </a>
                  )}
                  <a href={`tel:${h.number}`} className="font-semibold tabular-nums text-primary hover:underline">
                    {h.number}
                  </a>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Numbers checked for this academic demo — confirm locally in an emergency. LGBTQ+ users can
            also read our <Link href="/rights" className="text-primary hover:underline">rights guide</Link>.
          </p>
        </section>
      </div>
    </main>
  );
}
