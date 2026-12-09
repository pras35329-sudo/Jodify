/**
 * SERVER-ONLY LiveKit helpers (Phase 18).
 *
 * Join tokens are minted here with the API secret and never exposed to the
 * client except as the short-lived JWT the browser needs to connect. The guard
 * worker (ML service) joins the same room as a hidden subscriber.
 */
import { AccessToken } from "livekit-server-sdk";

export const LIVEKIT_URL = process.env.LIVEKIT_URL ?? "";

export function isLiveKitConfigured(): boolean {
  return Boolean(
    process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET,
  );
}

/** Mint a join token for `identity` in `room`, valid for 1 hour. */
export async function mintCallToken(
  room: string,
  identity: string,
  name?: string,
): Promise<string> {
  const at = new AccessToken(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!, {
    identity,
    name,
    ttl: "1h",
  });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });
  return at.toJwt();
}
