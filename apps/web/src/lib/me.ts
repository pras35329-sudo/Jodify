import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

/**
 * SERVER-ONLY: the signed-in user + their own profile row.
 *
 * Distinguishes "not signed in" (→ /login) from "the database/auth service
 * can't be reached" (→ throw, so the error page shows). Treating an outage as
 * "no profile" used to bounce fully-onboarded people back into onboarding.
 */
export class ServiceUnavailableError extends Error {
  constructor() {
    super("We can't reach Jodify's servers right now. Please try again in a minute.");
    this.name = "ServiceUnavailableError";
  }
}

function isNetworkError(error: any): boolean {
  if (!error) return false;
  return (
    error.name === "AuthRetryableFetchError" ||
    error.status === 0 ||
    /fetch failed|failed to fetch|ENOTFOUND|getaddrinfo|ECONNREFUSED|network/i.test(String(error.message ?? ""))
  );
}

export async function requireUser(supabase: SupabaseClient): Promise<User> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (isNetworkError(error)) throw new ServiceUnavailableError();
  if (!user) redirect("/login");
  return user;
}

export async function requireProfile<T = Record<string, any>>(
  supabase: SupabaseClient,
  columns = "id, display_name, role, onboarding_completed",
): Promise<{ user: User; profile: T | null }> {
  const user = await requireUser(supabase);
  const { data, error } = await supabase.from("profiles").select(columns).eq("id", user.id).maybeSingle();
  if (error) {
    // Unknown column (e.g. a migration not applied yet) or an outage — never
    // silently treat this as "not onboarded".
    throw isNetworkError(error) ? new ServiceUnavailableError() : new Error(error.message);
  }
  return { user, profile: (data as T) ?? null };
}

/** For onboarding-gated pages: send people who haven't finished to /onboarding. */
export async function requireOnboarded<T = Record<string, any>>(
  supabase: SupabaseClient,
  columns?: string,
): Promise<{ user: User; profile: T }> {
  const { user, profile } = await requireProfile<T>(supabase, columns);
  if (!(profile as any)?.onboarding_completed) redirect("/onboarding");
  return { user, profile: profile as T };
}
