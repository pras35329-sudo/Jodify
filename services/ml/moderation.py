"""Text moderation (CLAUDE F13 + F3).

Combines three signals on a chat message:
  - toxicity  : Detoxify if installed, else a small lexicon fallback
  - scam      : rule-based (money/crypto/off-platform/contact sharing)
  - dowry     : the trained classifier in dowry.py (F3)

Returns a structured verdict the app uses to flag messages, warn the recipient,
and enqueue admin review. Rules are intentionally transparent for the viva.
"""

from __future__ import annotations

import os
import re
from typing import Dict, List

import dowry as dowry_mod

MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")

# --- Scam rules -------------------------------------------------------------
_SCAM_PATTERNS = {
    "money_request": r"\b(send|transfer|need|pay|lend|loan)\b.{0,20}\b(money|cash|rupees|rs|₹|inr|amount|fees?)\b",
    "upi_wallet": r"\b(upi|paytm|phonepe|gpay|google pay|account number|a/c|ifsc)\b",
    "crypto": r"\b(bitcoin|btc|usdt|crypto|binance|wallet address|eth)\b",
    "gift_card": r"\b(gift card|amazon card|steam card|redeem code)\b",
    "offplatform": r"\b(whats ?app|telegram|signal|insta(gram)?|snapchat)\b|\bmy number is\b|\+?\d[\d \-]{8,}\d",
}
_SCAM_WEIGHTS = {
    "money_request": 0.6, "upi_wallet": 0.5, "crypto": 0.6,
    "gift_card": 0.6, "offplatform": 0.3,
}

# --- Toxicity lexicon fallback (kept short/non-exhaustive) -------------------
_TOX_LEXICON = {
    "idiot", "stupid", "shut up", "ugly", "worthless", "hate you",
    "bitch", "bastard", "slut", "whore", "kill yourself", "loser",
}


def _scam(text: str) -> Dict:
    t = (text or "").lower()
    matched: List[str] = []
    score = 0.0
    for name, pat in _SCAM_PATTERNS.items():
        if re.search(pat, t):
            matched.append(name)
            score = max(score, _SCAM_WEIGHTS[name])
    # Two+ signals together look much more like a scam.
    if len(matched) >= 2:
        score = min(1.0, score + 0.25)
    return {"score": round(score, 3), "matched": matched}


def _toxicity(text: str) -> Dict:
    # Prefer Detoxify if available.
    try:
        from detoxify import Detoxify  # type: ignore

        global _detox
        if "_detox" not in globals():
            _detox = Detoxify("original")
        res = _detox.predict(text)
        score = float(res.get("toxicity", 0.0))
        return {"score": round(score, 3), "source": "detoxify"}
    except Exception:
        t = (text or "").lower()
        hits = [w for w in _TOX_LEXICON if w in t]
        return {"score": 0.85 if hits else 0.0, "matched": hits, "source": "lexicon"}


def moderate_text(text: str) -> Dict:
    """Return a combined verdict for a chat message."""
    dc = dowry_mod.get_classifier(MODELS_DIR)
    dowry = dc.predict(text)
    scam = _scam(text)
    tox = _toxicity(text)

    labels: Dict[str, float] = {}
    if dowry["is_dowry"]:
        labels["dowry"] = dowry["prob"]
    if scam["score"] >= 0.5:
        labels["scam"] = scam["score"]
    if tox["score"] >= 0.5:
        labels["toxicity"] = tox["score"]

    flagged = bool(labels)
    # Highest-severity label drives the UI treatment.
    top = max(labels, key=labels.get) if labels else None
    return {
        "flagged": flagged,
        "label": top,
        "labels": labels,
        "detail": {"dowry": dowry, "scam": scam, "toxicity": tox},
    }
