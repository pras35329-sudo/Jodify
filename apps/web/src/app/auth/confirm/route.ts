import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Magic-link / OTP callback. Supabase redirects here after the user clicks the
 * email link. We exchange the code (PKCE) or verify the token hash, which sets
 * the session cookies, then send the user on.
 */
export async function GET(request: Request) {
  const { searchParams, origin: rawOrigin } = new URL(request.url);
  // 0.0.0.0 is a bind-all address a browser can't connect to; rewrite to localhost.
  const origin = rawOrigin.replace("0.0.0.0", "localhost");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = searchParams.get("next") ?? "/account";

  const supabase = createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as any,
      token_hash: tokenHash,
    });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=link_expired`);
}
