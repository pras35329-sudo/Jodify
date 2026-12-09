import { NextResponse, type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  // 0.0.0.0 is the dev server's bind address, not a real host. If someone opens
  // it, move them to localhost BEFORE they sign in: auth cookies (incl. Google's
  // PKCE verifier) are per-host, so switching mid-flow breaks sign-in.
  const host = request.headers.get("host") ?? "";
  if (host.startsWith("0.0.0.0")) {
    const url = request.nextUrl.clone();
    url.hostname = "localhost";
    return NextResponse.redirect(url, 307);
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    // Run on everything except static assets and image files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
