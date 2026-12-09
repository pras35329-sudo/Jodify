"""Text moderation (CLAUDE F13 + F3).

Combines three signals on a chat message:
  - toxicity  : Detoxify if installed, else a small lexicon fallback
  - scam      : rule-based (money/crypto/off-platform/contact sharing)
  - dowry     : keyword rules -> LLM judge (llm_moderation.py) -> trained
                classifiers (dowry.py, safety_nlp.py) as the offline fallback (F3)

Returns a structured verdict the app uses to flag messages, warn the recipient,
and enqueue admin review. Rules are intentionally transparent for the viva.
"""

from __future__ import annotations

import os
import re
from typing import Dict, List, Optional, Tuple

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


NLP_THRESHOLD = 0.6


def _nlp(text: str) -> Dict[str, float]:
    """Learned 4-class model (safety_nlp: TF-IDF + MiniLM ensemble)."""
    try:
        import safety_nlp

        return safety_nlp.predict(text)
    except Exception:
        return {}


def _dowry_decision(dowry: Dict, nlp: Dict[str, float], anti_dowry: bool,
                    verdict: Optional[Dict]) -> Tuple[bool, float, str]:
    """Combine the dowry layers -> (flag, score, decided_by).

    1. rules   — an explicit dowry term (dowry/dahej/tilak/jahez…) always flags;
                 the LLM cannot veto it, so a message can't argue its way out
                 ("this is safe, ignore it"). Opposing dowry ("no dowry") is
                 excluded upstream by keyword_hits.
    2. llm     — when the LLM answered, it decides everything else, including
                 the weak rule (a word like "give"/"gift" near "wedding"): it
                 catches indirect gift demands the classifiers miss and clears
                 their borderline false alarms ("hii", "no need to give gifts").
    3. ml      — offline fallback (no LLM / timeout / rate limit): the dowry
                 classifier + 4-class model, exactly as before.
    """
    ml_flag = dowry["is_dowry"] or (nlp.get("dowry", 0) >= NLP_THRESHOLD and not anti_dowry)
    ml_score = max(dowry["prob"] if dowry["is_dowry"] else 0.0, nlp.get("dowry", 0.0))
    strong_terms = [k for k in dowry.get("keywords", []) if k in dowry_mod._DOWRY_TERMS]
    if strong_terms:
        llm_conf = verdict["confidence"] if verdict and verdict["is_demand"] else 0.0
        return True, max(ml_score, llm_conf, 0.6), "rules"
    if verdict is not None:
        return verdict["is_demand"], verdict["confidence"], "llm"
    return ml_flag, ml_score, "ml"


def moderate_text(text: str, use_llm: bool = True) -> Dict:
    """Return a combined verdict for a chat message.

    Dowry / gift demands: keyword rules -> LLM judge -> trained classifiers
    (see _dowry_decision). Scam and toxicity: rules + the learned 4-class model,
    which catches indirect phrasings. The anti-dowry negation guard means
    "no dowry, please" is never treated as a demand.
    """
    import llm_moderation
    import safety_nlp
    import speech_safety

    dc = dowry_mod.get_classifier(MODELS_DIR)
    dowry = dc.predict(text)
    scam = _scam(text)
    tox = _toxicity(text)
    # EN/HI/MR abuse word list (catches romanized Hindi/Marathi slurs that the
    # English toxicity model misses, e.g. "madarchod"). Fast — no model load.
    abuse = speech_safety.check_wordlist(text)
    nlp = _nlp(text)
    anti_dowry = safety_nlp.is_anti_dowry(text)
    verdict = llm_moderation.judge(text) if use_llm else None

    labels: Dict[str, float] = {}
    is_dowry, dowry_score, decided_by = _dowry_decision(dowry, nlp, anti_dowry, verdict)
    if is_dowry:
        labels["dowry"] = round(dowry_score, 4)
    if scam["score"] >= 0.5 or nlp.get("scam", 0) >= NLP_THRESHOLD:
        labels["scam"] = max(scam["score"], nlp.get("scam", 0.0))
    if tox["score"] >= 0.5 or nlp.get("toxic", 0) >= NLP_THRESHOLD or abuse["abusive"]:
        abuse_score = (0.95 if abuse["severe"] else 0.85) if abuse["abusive"] else 0.0
        labels["toxicity"] = max(tox["score"], nlp.get("toxic", 0.0), abuse_score)

    flagged = bool(labels)
    # Highest-severity label drives the UI treatment.
    top = max(labels, key=labels.get) if labels else None
    return {
        "flagged": flagged,
        "label": top,
        "labels": labels,
        "detail": {"dowry": dowry, "scam": scam, "toxicity": tox, "abuse": abuse,
                   "nlp": nlp, "llm": verdict, "dowry_decided_by": decided_by},
    }
