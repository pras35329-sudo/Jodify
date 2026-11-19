"use client";

import {
  CalendarHeart,
  ChevronDown,
  FlaskConical,
  Heart,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  MessagesSquare,
  Scale,
  Shield,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/avatar";
import { ThemeToggle } from "@/components/theme-toggle";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Counts = { unread_chats: number; likes_you: number; todays_left: number };
type ShellUser = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  isAdmin: boolean;
  onboarded: boolean;
};

const PRIMARY = [
  { href: "/account", label: "Home", icon: Home },
  { href: "/matches", label: "Matches", icon: Heart, badge: "matches" as const },
  { href: "/chats", label: "Chats", icon: MessageCircle, badge: "chats" as const },
  { href: "/events", label: "Meetups", icon: CalendarHeart },
  { href: "/profile", label: "Profile", icon: User },
];

const MORE = [
  { href: "/family", label: "Family Mode", icon: Users },
  { href: "/couple", label: "Couple Mode", icon: Heart },
  { href: "/tools/talk-to-parents", label: "Talk to parents", icon: MessagesSquare },
  { href: "/safety", label: "Safety Centre", icon: ShieldCheck },
  { href: "/rights", label: "LGBTQ+ rights guide", icon: Scale },
  { href: "/research", label: "Research Lab", icon: FlaskConical },
];

function isActive(pathname: string, href: string) {
  return href === "/account" ? pathname === "/account" : pathname.startsWith(href);
}

function Dot({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-2 -top-1.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-[18px] text-primary-foreground">
      {n > 9 ? "9+" : n}
    </span>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [counts, setCounts] = useState<Counts>({ unread_chats: 0, likes_you: 0, todays_left: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; href: string } | null>(null);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const inChatRoom = /^\/chats\/[^/]+/.test(pathname);
  const badgeFor = (b?: "matches" | "chats") =>
    b === "chats" ? counts.unread_chats : b === "matches" ? counts.likes_you + counts.todays_left : 0;

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/nav", { cache: "no-store" });
      if (r.ok) setCounts(await r.json());
    } catch {
      /* offline — keep last counts */
    }
  }, []);

  // Refresh on navigation, focus, and every 45s.
  useEffect(() => {
    refresh();
    setMenuOpen(false);
  }, [pathname, refresh]);
  useEffect(() => {
    const t = setInterval(refresh, 45000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // Live: a message from someone else → toast + badge (RLS limits rows to my chats).
  useEffect(() => {
    const channel = supabase
      .channel(`inbox:${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as { conversation_id: string; sender_id: string; body: string };
        if (m.sender_id === user.id) return;
        if (pathRef.current === `/chats/${m.conversation_id}`) return;
        setToast({ text: m.body, href: `/chats/${m.conversation_id}` });
        refresh();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, user.id, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  async function signOut() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const more = user.isAdmin
    ? [...MORE, { href: "/admin/moderation", label: "Admin · Moderation", icon: Shield }]
    : MORE;

  return (
    <div className="min-h-dvh bg-secondary/20">
      {/* Top bar */}
      <header
        className={cn(
          "sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70",
          inChatRoom && "hidden md:block",
        )}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/account" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-glow">
              <Heart className="h-4 w-4 fill-current" />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight">Jodify</span>
          </Link>

          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
            {PRIMARY.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="relative">
                    {item.label}
                    <Dot n={badgeFor(item.badge)} />
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-full p-1 pr-2 hover:bg-accent"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <Avatar name={user.name} url={user.avatarUrl} size={32} />
                <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
                <Menu className="h-4 w-4 text-muted-foreground sm:hidden" />
              </button>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setMenuOpen(false)}
                  />
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border bg-popover p-1.5 shadow-lg"
                  >
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-semibold">{user.name ?? "Your account"}</p>
                      <Link href="/profile" className="text-xs text-primary hover:underline">
                        View & edit profile
                      </Link>
                    </div>
                    <div className="my-1 h-px bg-border" />
                    {more.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-accent"
                      >
                        <item.icon className="h-4 w-4 text-muted-foreground" />
                        {item.label}
                      </Link>
                    ))}
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={signOut}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-destructive hover:bg-accent"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {!user.onboarded && !pathname.startsWith("/family") && (
        <div className="border-b bg-primary/10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
            <span>Finish your profile to start getting matches.</span>
            <Link href="/onboarding" className="font-semibold text-primary hover:underline">
              Continue onboarding →
            </Link>
          </div>
        </div>
      )}

      <main className={cn(inChatRoom ? "pb-0" : "pb-24 md:pb-10")}>{children}</main>

      {/* Mobile bottom tabs */}
      {!inChatRoom && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto grid max-w-md grid-cols-5">
            {PRIMARY.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <span className="relative">
                    <item.icon className={cn("h-5 w-5", active && "fill-primary/15")} />
                    <Dot n={badgeFor(item.badge)} />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {/* New-message toast */}
      {toast && (
        <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
          <div className="flex w-full max-w-sm items-center gap-3 rounded-xl border bg-popover p-3 shadow-lg">
            <MessageCircle className="h-5 w-5 shrink-0 text-primary" />
            <Link href={toast.href} className="min-w-0 flex-1" onClick={() => setToast(null)}>
              <p className="text-sm font-semibold">New message</p>
              <p className="truncate text-sm text-muted-foreground">{toast.text}</p>
            </Link>
            <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
