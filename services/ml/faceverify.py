"""Selfie verification (CLAUDE F13).

Compares a selfie to the profile photo with DeepFace if installed; otherwise
reports `available: false`. A match grants the "verified" badge. This is NOT
identity/KYC (a non-goal) — only a liveness-ish "same person" signal.
"""

from __future__ import annotations

import base64
import tempfile


def _write_tmp(image_b64: str, suffix: str = ".jpg") -> str:
    raw = base64.b64decode(image_b64)
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
        f.write(raw)
        return f.name


def verify(selfie_b64: str, profile_b64: str) -> dict:
    try:
        from deepface import DeepFace  # type: ignore
    except Exception:
        return {"available": False, "verified": None, "reason": "deepface not installed"}
    try:
        a = _write_tmp(selfie_b64)
        b = _write_tmp(profile_b64)
        res = DeepFace.verify(a, b, enforce_detection=False)
        return {
            "available": True,
            "verified": bool(res.get("verified")),
            "distance": round(float(res.get("distance", 1.0)), 4),
        }
    except Exception as e:  # pragma: no cover
        return {"available": False, "verified": None, "reason": str(e)}
