import {
  CalendarHeart,
  Gauge,
  HeartHandshake,
  PiggyBank,
  CheckCircle2,
  Circle,
  FlaskConical,
  Heart,
  MessageCircle,
  MessagesSquare,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ServiceUnavailableError } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Home — Jodify" };
export const dynamic = "force-dynamic";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Home dashboard: what's waiting for you today + how strong your profile is. */
export default async function HomePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null; // layout already redirects

  const [{ data: p, error: profileError }, { count: photoCount }, { data: qa }, { data: bp }, { data: ver }, { data: counts }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, bio, interests, onboarding_completed, no_dowry_pledge, city, profession")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("photos").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase.from("questionnaire_answers").select("section").eq("user_id", user.id),
      supabase.from("blueprint").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabase.from("verifications").select("status").eq("user_id", user.id).eq("status", "verified").limit(1),
      supabase.rpc("nav_counts"),
    ]);

  // An outage must never look like "not onboarded" (that used to show the form again).
  if (profileError) throw new ServiceUnavailableError();

  const c = (Array.isArray(counts) ? counts[0] : counts) ?? {
    unread_chats: 0,
    likes_you: 0,
    todays_left: 0,
  };
  const sections = new Set((qa ?? []).map((r: any) => r.section));

  // Profile strength — each item is something that measurably improves matching.
  const checklist = [
    { label: "Add at least 2 photos", done: (photoCount ?? 0) >= 2, href: "/profile" },
    { label: "Write a bio (60+ characters)", done: (p?.bio ?? "").length >= 60, href: "/profile" },
    { label: "Pick 5+ interests", done: (p?.interests ?? []).length >= 5, href: "/profile" },
    {
      label: "Answer the values & personality quiz",
      done: sections.has("personality_values"),
      href: "/onboarding",
    },
    { label: "Answer conflict-style scenarios", done: sections.has("conflict"), href: "/onboarding" },
    { label: "Complete your Life Blueprint", done: !!bp, href: "/onboarding" },
    { label: "Verify with a selfie", done: (ver ?? []).length > 0, href: "/profile#verify" },
  ];
  const done = checklist.filter((x) => x.done).length;
  const pct = Math.round((done / checklist.length) * 100);
  const name = p?.display_name ?? user.email?.split("@")[0] ?? "there";

  if (!p?.onboarding_completed) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
          <Sparkles className="mx-auto h-10 w-10 text-primary" />
          <h1 className="mt-4 text-2xl font-bold">Welcome to Jodify, {name}</h1>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            A few thoughtful questions about you, your values, and the life you want. It takes
            about 8 minutes and powers every match we suggest — with a reason for each one.
          </p>
          <Button asChild size="lg" className="mt-6">
            <Link href="/onboarding">Build my profile</Link>
          </Button>
          <p className="mt-4 text-xs text-muted-foreground">
            Here as a parent or guardian?{" "}
            <Link href="/family" className="text-primary hover:underline">
              Go to Family Mode
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const stats = [
    {
      href: "/matches",
      icon: Heart,
      value: c.todays_left,
      label: c.todays_left === 1 ? "match waiting today" : "matches waiting today",
      hint: c.todays_left ? "Review today's set" : "You're caught up — new set tomorrow",
    },
    {
      href: "/likes",
      icon: Sparkles,
      value: c.likes_you,
      label: c.likes_you === 1 ? "person likes you" : "people like you",
      hint: c.likes_you ? "See who — then accept or decline" : "Likes appear here",
    },
    {
      href: "/chats",
      icon: MessageCircle,
      value: c.unread_chats,
      label: c.unread_chats === 1 ? "unread chat" : "unread chats",
      hint: c.unread_chats ? "Someone's waiting on you" : "No one's waiting on a reply",
    },
  ];

  const tools = [
    { href: "/readiness", icon: Gauge, title: "My readiness", text: "What's holding you back — and what might help. 2-minute check-in." },
    { href: "/tools/money-map", icon: PiggyBank, title: "Money Map", text: "When could you comfortably marry? 4,000 simulated futures." },
    { href: "/tools/soft-startup", icon: HeartHandshake, title: "Soft start-up coach", text: "Say hard things kindly — before you hit send." },
    { href: "/tools/talk-to-parents", icon: MessagesSquare, title: "Talk to parents", text: "Respectful talking points, in English or Hindi." },
    { href: "/events", icon: CalendarHeart, title: "Meetups", text: "Small group events near you, picked by interests." },
    { href: "/family", icon: Users, title: "Family Mode", text: "Let family suggest — you stay in control." },
    { href: "/safety", icon: ShieldCheck, title: "Safety Centre", text: "How we protect you, and how to get help." },
    { href: "/research", icon: FlaskConical, title: "Research Lab", text: "Why our generation hesitates — the data." },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {greeting()}, {name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Slow, intentional matching — a few thoughtful people a day, each with a reason.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="group rounded-2xl border bg-card p-5 shadow-sm transition-colors hover:border-primary/40"
          >
            <s.icon className="h-5 w-5 text-primary" />
            <p className="mt-3 text-3xl font-bold tabular-nums">{s.value}</p>
            <p className="text-sm font-medium">{s.label}</p>
            <p className="mt-1 text-xs text-muted-foreground group-hover:text-foreground">{s.hint}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border bg-card p-5 shadow-sm lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Profile strength</h2>
            <span className="text-sm font-semibold tabular-nums text-primary">{pct}%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <ul className="mt-4 space-y-2">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-sm">
                {item.done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                {item.done ? (
                  <span className="text-muted-foreground line-through decoration-muted-foreground/40">
                    {item.label}
                  </span>
                ) : (
                  <Link href={item.href} className="hover:text-primary hover:underline">
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {!p?.no_dowry_pledge && (
            <p className="mt-4 rounded-lg bg-accent/50 p-3 text-xs text-muted-foreground">
              Tip: taking the <span className="font-medium text-foreground">no-dowry pledge</span>{" "}
              adds a badge to your card — many people filter for it.
            </p>
          )}
        </section>

        <section className="lg:col-span-3">
          <h2 className="mb-3 font-semibold">Tools for the hard parts</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {tools.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className="flex gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/40"
              >
                <t.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-semibold">{t.title}</p>
                  <p className="text-xs text-muted-foreground">{t.text}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
