import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * OAuth (Google) + magic-link callback. Supabase redirects here with either a
 * PKCE `code` or a `token_hash`; we exchange it for a session (sets cookies)
 * and send the user on. Any failure is passed back to /login as a readable
 * reason instead of silently bouncing to the sign-in page.
 */
export async function GET(request: Request) {
  const { searchParams, origin: rawOrigin } = new URL(request.url);
  // 0.0.0.0 is a bind-all address a browser can't connect to; rewrite to localhost.
  const origin = rawOrigin.replace("0.0.0.0", "localhost");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next") ?? "/account";
  // Only allow same-site relative paths (no open redirect).
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/account";

  const fail = (reason: string) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(reason)}`);

  // The provider itself reported a problem (e.g. user cancelled on Google).
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");
  if (providerError) return fail(providerError);

  try {
    const supabase = createClient();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}${next}`);
      // Most common cause: the sign-in started on a different address
      // (e.g. phone IP vs localhost), so the browser lost the PKCE verifier.
      return fail(
        /code verifier|code_verifier|both auth code and code verifier/i.test(error.message)
          ? "Sign-in started on a different address. Please start again from this page."
          : error.message,
      );
    }
    if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({ type: type as any, token_hash: tokenHash });
      if (!error) return NextResponse.redirect(`${origin}${next}`);
      return fail("This sign-in link has expired or was already used. Please request a new one.");
    }
  } catch {
    return fail("We couldn't reach the sign-in server. Please try again in a minute.");
  }
  return fail("That sign-in link is incomplete. Please try again.");
}
