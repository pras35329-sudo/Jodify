/**
 * SERVER-ONLY client for the FastAPI ML service.
 *
 * Every call carries the shared `X-Service-Key`, so the ML service can refuse
 * requests that don't come from this server — its endpoints accept user ids,
 * and must never be callable directly from the internet.
 */
export const ML_BASE =
  process.env.ML_SERVICE_URL ?? process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

export function mlFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const key = process.env.ML_SERVICE_KEY;
  if (key) headers.set("X-Service-Key", key);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${ML_BASE}${path}`, { ...init, headers, cache: "no-store" });
}
