"""Decision engine for the video-call safety guard (Phase 18).

Pure and testable: it takes per-frame / per-utterance signals and decides when to
warn and when to end the call. Keeping it separate from the LiveKit plumbing means
we can unit-test the rules without a media server.

Rules (see docs/PLAN_verification_and_video_calls.md §18.3, configurable):
  * Nudity:  an exposed-genitalia/breast/buttocks frame in >=2 of the last 3 frames
             -> END + temporary ban. (The worker confirms with the 640m model first.)
  * Gesture: the obscene gesture in >=3 frames within 5 s -> END + evidence.
             No auto-ban on its own (the DB checks for a repeat within 30 days).
  * Abuse:   a severe term -> END + ban immediately; otherwise the first phrase
             warns, the second ends + bans.

The guard never bans permanently — it raises a *temporary* sanction that stays
until the single admin reviews it.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Deque, Optional, Tuple

NUDITY_WINDOW = 3
NUDITY_MIN_HITS = 2
GESTURE_WINDOW_S = 5.0
GESTURE_MIN_HITS = 3


@dataclass
class Action:
    """What the guard should do in response to the latest signal."""
    end_call: bool = False
    warn: bool = False
    kind: str = ""              # 'nudity' | 'gesture' | 'abuse'
    sanction: bool = False      # raise a temporary ban on the offender
    reason: str = ""            # short human-readable reason (for evidence/UI)


NOOP = Action()


@dataclass
class GuardDecision:
    """Accumulates signals for ONE participant and decides warn/end."""

    nudity_frames: Deque[bool] = field(default_factory=lambda: deque(maxlen=NUDITY_WINDOW))
    gesture_times: Deque[float] = field(default_factory=deque)
    abuse_warnings: int = 0
    ended: bool = False

    # --- video ------------------------------------------------------------
    def on_nudity_frame(self, exposed: bool) -> Action:
        if self.ended:
            return NOOP
        self.nudity_frames.append(bool(exposed))
        if sum(self.nudity_frames) >= NUDITY_MIN_HITS:
            self.ended = True
            return Action(end_call=True, kind="nudity", sanction=True,
                          reason="Explicit nudity detected on camera.")
        return NOOP

    def on_gesture_frame(self, is_gesture: bool, t: float) -> Action:
        if self.ended:
            return NOOP
        if is_gesture:
            self.gesture_times.append(t)
        # Drop anything older than the window.
        while self.gesture_times and t - self.gesture_times[0] > GESTURE_WINDOW_S:
            self.gesture_times.popleft()
        if len(self.gesture_times) >= GESTURE_MIN_HITS:
            self.ended = True
            return Action(end_call=True, kind="gesture", sanction=False,
                          reason="Obscene gesture detected on camera.")
        return NOOP

    # --- audio ------------------------------------------------------------
    def on_speech(self, abusive: bool, severe: bool) -> Action:
        if self.ended:
            return NOOP
        if severe:
            self.ended = True
            return Action(end_call=True, kind="abuse", sanction=True,
                          reason="Severe abusive language.")
        if abusive:
            self.abuse_warnings += 1
            if self.abuse_warnings >= 2:
                self.ended = True
                return Action(end_call=True, kind="abuse", sanction=True,
                              reason="Repeated abusive language after a warning.")
            return Action(warn=True, kind="abuse", reason="Please keep the conversation respectful.")
        return NOOP
