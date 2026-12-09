"use client";

import { Heart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Email + password auth (no emails sent → no rate limits, works on mobile).
 * A magic-link option is kept as a secondary path.
 */
export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setRawError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const setError = (msg: string | null) => setRawError(msg ? friendlyAuthError(msg) : null);

  // Show why a Google / link sign-in bounced back here (set by /auth/confirm).
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("error");
    if (reason) setRawError(friendlyAuthError(reason));
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <Shell>
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Supabase not configured</CardTitle>
            <CardDescription>
              Add the Supabase env vars to <code>apps/web/.env.local</code>.
            </CardDescription>
          </CardHeader>
        </Card>
      </Shell>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    const supabase = createClient();

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setLoading(false);
      if (error) return setError(error.message);
      router.push("/account");
      router.refresh();
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password });
      setLoading(false);
      if (error) return setError(error.message);
      if (data.session) {
        router.push("/account");
        router.refresh();
      } else {
        // "Confirm email" is on in Supabase → ask them to turn it off, or sign in.
        setNotice(
          "Account created. If sign-in doesn't work, turn off “Confirm email” in Supabase (Authentication → Sign In / Providers → Email), then sign in.",
        );
        setMode("signin");
      }
    }
  }

  async function signInWithGoogle() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${siteOrigin()}/auth/confirm?next=/account`,
      },
    });
    // On success the browser is redirected to Google, so we only reach here on error.
    if (error) {
      setLoading(false);
      setError(error.message);
    }
  }

  async function magicLink() {
    if (!email) return setError("Enter your email first.");
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${siteOrigin()}/auth/confirm?next=/account`,
      },
    });
    setLoading(false);
    if (error) return setError(error.message);
    setNotice(`We emailed a sign-in link to ${email} (if the mailer isn't rate-limited).`);
  }

  return (
    <Shell>
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-8">
          <h1 className="text-4xl leading-tight">
            {mode === "signin" ? "Welcome back" : "Begin, gently"}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {mode === "signin"
              ? "Sign in to see today's thoughtful matches."
              : "Create your account — it's free, and you're always in control."}
          </p>
        </div>
        <div>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={signInWithGoogle}
            disabled={loading}
          >
            <GoogleIcon className="mr-2 h-4 w-4" />
            Continue with Google
          </Button>

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>

          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
                setNotice(null);
              }}
            >
              {mode === "signin" ? "Create an account" : "I already have an account"}
            </button>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={magicLink}
              disabled={loading}
            >
              Email me a link instead
            </button>
          </div>

          {notice && (
            <p className="mt-4 rounded-xl bg-accent/60 p-3 text-sm text-accent-foreground">{notice}</p>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
            By continuing you confirm you&apos;re 18+ and agree to treat everyone with respect.
            Read our <Link href="/safety" className="underline hover:text-foreground">Safety Centre</Link>.
          </p>
        </div>
      </div>
    </Shell>
  );
}

/** Turn raw auth errors into something a person can act on. */
function friendlyAuthError(msg: string): string {
  if (/failed to fetch|fetch failed|network|ENOTFOUND|load failed/i.test(msg)) {
    return "We can't reach the sign-in server right now. Check your internet — if it keeps happening, the Jodify database may be paused. Please try again in a minute.";
  }
  if (/invalid login credentials/i.test(msg)) {
    return "That email and password don't match. If you signed up with Google, use “Continue with Google” instead.";
  }
  if (/already registered|already been registered|user already exists/i.test(msg)) {
    return "An account with this email already exists — sign in instead, or use “Continue with Google”.";
  }
  if (/email not confirmed/i.test(msg)) {
    return "Please confirm your email first (check your inbox), then sign in.";
  }
  if (/access_denied|cancel/i.test(msg)) {
    return "Google sign-in was cancelled. You can try again whenever you're ready.";
  }
  return msg;
}

/**
 * The browser's origin, but with the unroutable bind-all address 0.0.0.0
 * rewritten to localhost. A real LAN IP (phone on same network) is left as-is,
 * so OAuth redirects resolve to an address the browser can actually reach.
 */
function siteOrigin() {
  if (typeof window === "undefined") return "";
  return window.location.origin.replace("0.0.0.0", "localhost");
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.15-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.85 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.67-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.67 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel (desktop) */}
      <aside className="relative hidden overflow-hidden bg-[hsl(330_25%_11%)] p-12 text-[hsl(30_30%_95%)] lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-aurora opacity-90" />
        <div className="absolute inset-0 bg-grain opacity-30" />
        <Link href="/" className="relative flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Heart className="h-4 w-4 fill-current" />
          </span>
          <span className="font-display text-xl font-semibold">Jodify</span>
        </Link>
        <div className="relative max-w-md">
          <p className="font-display text-4xl leading-tight">
            &ldquo;A few thoughtful people a day — each with a <em className="text-gold">reason</em>.&rdquo;
          </p>
          <ul className="mt-8 space-y-3 text-sm text-[hsl(30_20%_78%)]">
            {["Every match explains why it was suggested", "No dowry, ever — demands are flagged in chat", "All genders and orientations, privately"].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-gold">✓</span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-[hsl(30_15%_60%)]">An academic research demo · free and open tools</p>
      </aside>

      {/* Form */}
      <div className="flex flex-col">
        <div className="flex items-center justify-between p-4 lg:hidden">
          <Link href="/" className="font-display text-xl font-semibold">Jodify</Link>
        </div>
        <div className="flex flex-1 items-center justify-center bg-aurora px-5 py-10 lg:bg-none">
          {children}
        </div>
      </div>
    </main>
  );
}
