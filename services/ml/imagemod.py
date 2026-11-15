"""NSFW image moderation (CLAUDE F13).

Uses NudeNet if installed; otherwise reports `available: false` so the caller can
fall back to manual review. No heavy dependency is required to run the service.
"""

from __future__ import annotations

import base64
import tempfile
from typing import Optional

_detector = None


def _load():
    global _detector
    if _detector is not None:
        return _detector
    try:
        from nudenet import NudeDetector  # type: ignore

        _detector = NudeDetector()
    except Exception:
        _detector = False
    return _detector


def check_nsfw(image_b64: str) -> dict:
    det = _load()
    if not det:
        return {"available": False, "nsfw": None, "reason": "nudenet not installed"}
    try:
        raw = base64.b64decode(image_b64)
        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as f:
            f.write(raw)
            path = f.name
        detections = det.detect(path)
        exposed = [d for d in detections if "EXPOSED" in d.get("class", "")]
        score = max((d.get("score", 0.0) for d in exposed), default=0.0)
        return {"available": True, "nsfw": bool(exposed), "score": round(float(score), 3)}
    except Exception as e:  # pragma: no cover
        return {"available": False, "nsfw": None, "reason": str(e)}
