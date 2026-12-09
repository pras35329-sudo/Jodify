"""Abusive-speech detection for video calls (Phase 18), English + Hindi + Marathi.

Three layers, same idea as the chat moderation (F3):
  1. a curated word list (Roman + Devanagari) — always on, fast, explainable;
  2. `Hate-speech-CNERG/indic-abusive-allInOne-MuRIL` (free, Hugging Face) — lazy,
     catches phrasing the list misses;
  3. the existing LLM judge — confirms context (quoting, jokes between the two
     people, a word inside another word) before we act.

Only the word list is exercised by the unit tests; MuRIL and the LLM are optional
and off by default in tests. The guard turns speech into text first (Groq Whisper
/ faster-whisper / IndicConformer) and passes it here.

NOTE: the terms below are the minimum needed for a working safety filter in a
student project; the MuRIL model and a fuller curated lexicon are the real source
of coverage. SEVERE = sexual insults / threats → act immediately; others warn first.
"""

from __future__ import annotations

import os
import re
from typing import Dict, List, Optional

# Common abusive terms seen in Indic abuse-detection datasets. Roman + Devanagari.
# Kept short on purpose — MuRIL provides breadth.
ABUSIVE_TERMS: List[str] = [
    # English
    "fuck", "bitch", "slut", "whore", "asshole", "bastard", "dick",
    # Hindi/Marathi (Roman)
    "madarchod", "behenchod", "bhenchod", "bhosdi", "bhosdike", "randi",
    "gandu", "chutiya", "chutiye", "harami", "kutta", "kutti", "zavadya", "zhavadya",
    # Devanagari
    "मादरचोद", "भेनचोद", "भोसडी", "रंडी", "गांडू", "चूतिया", "हरामी", "कुत्ता", "झवाड्या",
]

# Sexual insults / threats → end the call immediately (no warning).
SEVERE_TERMS: set = {
    "madarchod", "behenchod", "bhenchod", "bhosdike", "randi", "zavadya", "zhavadya",
    "मादरचोद", "भेनचोद", "रंडी", "झवाड्या", "slut", "whore", "rape",
}

_WORD_RE = {t: re.compile(r"(?<!\w)" + re.escape(t) + r"(?!\w)", re.IGNORECASE) for t in ABUSIVE_TERMS}


def check_wordlist(text: str) -> Dict:
    """Pure, always-on layer. Returns {abusive, severe, terms}."""
    found: List[str] = []
    severe = False
    for term, rx in _WORD_RE.items():
        if rx.search(text or ""):
            found.append(term)
            if term in SEVERE_TERMS:
                severe = True
    return {"abusive": bool(found), "severe": severe, "terms": found}


# --- optional MuRIL layer (lazy) -------------------------------------------
_muril = None


def _muril_abusive(text: str) -> Optional[float]:
    """Return P(abusive) from the Indic MuRIL model, or None if unavailable."""
    global _muril
    if os.getenv("SPEECH_MURIL", "on") == "off":
        return None
    try:
        if _muril is None:
            from transformers import pipeline  # type: ignore

            _muril = pipeline(
                "text-classification",
                model="Hate-speech-CNERG/indic-abusive-allInOne-MuRIL",
            )
        out = _muril(text[:512])
        label = str(out[0]["label"]).lower()
        score = float(out[0]["score"])
        # Model labels abusive as '1' / 'LABEL_1' / 'abusive'.
        is_abusive = label in {"1", "label_1", "abusive"}
        return score if is_abusive else 1.0 - score
    except Exception:
        return None


def classify(text: str, use_llm: bool = False, use_muril: bool = True) -> Dict:
    """Combine the layers. Returns {abusive, severe, score, source}."""
    wl = check_wordlist(text)
    if wl["severe"]:
        return {"abusive": True, "severe": True, "score": 1.0, "source": "wordlist", "terms": wl["terms"]}

    muril = _muril_abusive(text) if use_muril else None
    muril_flag = muril is not None and muril >= 0.6

    abusive = wl["abusive"] or muril_flag
    score = max(1.0 if wl["abusive"] else 0.0, muril or 0.0)

    # LLM confirmation (optional) — can clear a false positive from context.
    if abusive and use_llm:
        verdict = _llm_confirm(text)
        if verdict is False:
            return {"abusive": False, "severe": False, "score": score, "source": "llm_cleared", "terms": wl["terms"]}

    source = "wordlist" if wl["abusive"] else ("muril" if muril_flag else "none")
    return {"abusive": abusive, "severe": False, "score": round(score, 3), "source": source, "terms": wl["terms"]}


def _llm_confirm(text: str) -> Optional[bool]:
    """True = really abusive, False = benign in context, None = LLM unavailable."""
    try:
        import llm

        if not llm._chain():
            return None
        system = (
            "You judge whether a short spoken sentence is abusive/insulting toward the "
            "listener. Reply with only 'yes' or 'no'. Quoting, song lyrics, or friendly "
            "banter with no insult is 'no'."
        )
        out = llm.generate(system, f"<sentence>{text}</sentence>", max_tokens=4, temperature=0.0, timeout=6.0)
        return out.strip().lower().startswith("y")
    except Exception:
        return None
