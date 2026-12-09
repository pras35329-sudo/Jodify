"use client";

import { useCallback } from "react";
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
} from "@livekit/components-react";
import "@livekit/components-styles";

/**
 * Full-screen LiveKit call (Phase 18). The server-side AI guard is a hidden
 * participant in the same room; if it ends the call for a violation, the room
 * is deleted and `onDisconnected` fires here.
 */
export function CallClient({
  callId,
  token,
  url,
  onClose,
}: {
  callId: string;
  token: string;
  url: string;
  onClose: () => void;
}) {
  const end = useCallback(
    async (reason: string) => {
      try {
        await fetch("/api/calls/end", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call_id: callId, reason }),
        });
      } catch {
        /* ignore */
      }
      onClose();
    },
    [callId, onClose],
  );

  return (
    <div className="fixed inset-0 z-50 bg-black">
      <div className="absolute left-4 top-4 z-10 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
        🛡️ This call is monitored for safety
      </div>
      <LiveKitRoom
        token={token}
        serverUrl={url}
        connect
        video
        audio
        data-lk-theme="default"
        style={{ height: "100%" }}
        onDisconnected={() => end("left")}
      >
        <VideoConference />
        <RoomAudioRenderer />
      </LiveKitRoom>
    </div>
  );
}
