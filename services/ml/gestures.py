"""Obscene-gesture detection from hand landmarks (Phase 18 safety guard).

MediaPipe's Hand Landmarker returns 21 points per hand. We don't need a trained
classifier for the middle finger — it's a geometry rule, which is explainable and
needs no training data: the middle finger is extended while the index, ring and
little fingers are folded. (A custom MediaPipe Model-Maker classifier is the
upgrade path for more gestures.)

Landmark index convention (MediaPipe):
  0 = wrist
  thumb  1..4   index 5..8   middle 9..12   ring 13..16   pinky 17..20
Tips are 4, 8, 12, 16, 20; PIP joints are 3, 6, 10, 14, 18.
Points are (x, y) or (x, y, z) in any consistent units — we only use distances.
"""

from __future__ import annotations

import math
from typing import List, Sequence, Tuple

WRIST = 0
TIPS = {"thumb": 4, "index": 8, "middle": 12, "ring": 16, "pinky": 20}
PIPS = {"thumb": 2, "index": 6, "middle": 10, "ring": 14, "pinky": 18}

Point = Sequence[float]


def _dist(a: Point, b: Point) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def finger_extended(landmarks: List[Point], finger: str) -> bool:
    """A finger is extended when its tip is farther from the wrist than its PIP.

    Orientation-independent (works for any hand rotation), unlike a y-only test.
    """
    wrist = landmarks[WRIST]
    tip = landmarks[TIPS[finger]]
    pip = landmarks[PIPS[finger]]
    return _dist(tip, wrist) > _dist(pip, wrist)


def is_middle_finger(landmarks: List[Point]) -> bool:
    """True if the hand shows the middle-finger gesture.

    Middle extended; index, ring and pinky folded. The thumb is ignored (its
    position varies between the gesture and a neutral hand).
    """
    if landmarks is None or len(landmarks) < 21:
        return False
    return (
        finger_extended(landmarks, "middle")
        and not finger_extended(landmarks, "index")
        and not finger_extended(landmarks, "ring")
        and not finger_extended(landmarks, "pinky")
    )


def detect_obscene_gestures(hands: List[List[Point]]) -> Tuple[bool, str]:
    """Check every detected hand in a frame. Returns (found, which)."""
    for lm in hands or []:
        if is_middle_finger(lm):
            return True, "middle_finger"
    return False, ""
