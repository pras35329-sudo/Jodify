"""Compatibility scoring + explainability (CLAUDE §5).

This is the APP's ranker (what we show users), distinct from the hidden
ground-truth in seed/compatibility.py. It combines structured signals:

  blueprint alignment, values, personality, interests, financial, conflict style,
  and (optionally) semantic bio similarity from embeddings.

FAIRNESS: religion, caste/community, and skin tone are NEVER inputs here.

All functions are pure and operate on plain dicts so they're easy to unit-test
and to explain in a viva.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

# Component weights (must cover every component used). When bio embeddings are
# missing, that component is dropped and the rest are renormalised.
WEIGHTS = {
    "blueprint": 0.25,
    "values": 0.12,
    "personality": 0.13,
    "interests": 0.12,
    "financial": 0.12,
    "conflict": 0.11,
    "bio_semantic": 0.15,
}

# Friendly labels for the F2 blueprint comparison + explanations.
BLUEPRINT_FIELDS = {
    "career_after_marriage": "careers after marriage",
    "living_arrangement": "living arrangement",
    "chores_split": "sharing chores",
    "finances": "handling finances",
    "relocation": "relocation",
    "surname_change": "surname",
    "caring_for_parents": "caring for parents",
}

# Pairwise compatibility between conflict styles (symmetric).
_CONFLICT = {
    ("collaborative", "collaborative"): 1.0,
    ("collaborative", "validating"): 0.9,
    ("collaborative", "avoidant"): 0.7,
    ("collaborative", "volatile"): 0.6,
    ("validating", "validating"): 0.9,
    ("validating", "avoidant"): 0.6,
    ("validating", "volatile"): 0.5,
    ("avoidant", "avoidant"): 0.4,
    ("avoidant", "volatile"): 0.3,
    ("volatile", "volatile"): 0.2,
}


def _jaccard(a, b) -> float:
    sa, sb = set(a or []), set(b or [])
    union = sa | sb
    return len(sa & sb) / len(union) if union else 0.0


def _conflict_pair(x: str, y: str) -> float:
    return _CONFLICT.get((x, y)) or _CONFLICT.get((y, x)) or 0.5


def cosine(a: Optional[List[float]], b: Optional[List[float]]) -> Optional[float]:
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return None
    # Map cosine [-1,1] → [0,1].
    return max(0.0, min(1.0, (dot / (na * nb) + 1) / 2))


# --- Component scorers ------------------------------------------------------
def blueprint_alignment(a: dict, b: dict) -> float:
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    fields = [f for f in BLUEPRINT_FIELDS if f in ba and f in bb]
    if not fields:
        return 0.0
    return sum(1 for f in fields if ba[f] == bb[f]) / len(fields)


def personality_similarity(a: dict, b: dict) -> float:
    pa, pb = a.get("big5") or {}, b.get("big5") or {}
    keys = [k for k in pa if k in pb]
    if not keys:
        return 0.0
    diff = sum(abs(pa[k] - pb[k]) for k in keys) / len(keys)
    return 1.0 - diff / 4.0


def financial_compat(a: dict, b: dict) -> float:
    fa, fb = a.get("financial") or {}, b.get("financial") or {}
    parts: List[float] = []
    if "spender_saver" in fa and "spender_saver" in fb:
        parts.append(1.0 - abs(fa["spender_saver"] - fb["spender_saver"]) / 4.0)
    if "wedding_budget" in fa and "wedding_budget" in fb:
        if "no_preference" in (fa["wedding_budget"], fb["wedding_budget"]):
            parts.append(0.75)
        else:
            parts.append(1.0 if fa["wedding_budget"] == fb["wedding_budget"] else 0.4)
    return sum(parts) / len(parts) if parts else 0.5


def conflict_compat(a: dict, b: dict) -> float:
    ca, cb = a.get("conflict") or {}, b.get("conflict") or {}
    scenarios = [s for s in ca if s in cb]
    if not scenarios:
        return 0.5
    return sum(_conflict_pair(ca[s], cb[s]) for s in scenarios) / len(scenarios)


# --- Overall score ----------------------------------------------------------
def compatibility(a: dict, b: dict) -> Tuple[float, Dict[str, float]]:
    """Return (overall 0-1, component raw values 0-1)."""
    comps: Dict[str, float] = {
        "blueprint": blueprint_alignment(a, b),
        "values": _jaccard(a.get("values"), b.get("values")),
        "personality": personality_similarity(a, b),
        "interests": _jaccard(a.get("interests"), b.get("interests")),
        "financial": financial_compat(a, b),
        "conflict": conflict_compat(a, b),
    }
    bio = cosine(a.get("bio_embedding"), b.get("bio_embedding"))
    if bio is not None:
        comps["bio_semantic"] = bio

    active = {k: WEIGHTS[k] for k in comps}
    total_w = sum(active.values())
    score = sum(comps[k] * active[k] for k in comps) / total_w if total_w else 0.0
    return max(0.0, min(1.0, score)), comps


# --- F2: blueprint comparison (aligned / mismatched) ------------------------
def blueprint_comparison(a: dict, b: dict) -> List[dict]:
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    rows = []
    for field, label in BLUEPRINT_FIELDS.items():
        if field in ba and field in bb:
            rows.append(
                {
                    "field": field,
                    "label": label,
                    "a": ba[field],
                    "b": bb[field],
                    "aligned": ba[field] == bb[field],
                }
            )
    return rows


# --- F18: explanation -------------------------------------------------------
def explanation(a: dict, b: dict) -> Tuple[str, List[str]]:
    """Return (sentence, factor list). Deterministic; LLM phrasing is optional
    and handled by the caller."""
    factors: List[str] = []

    if a.get("city") and a.get("city") == b.get("city"):
        factors.append(f"you're both in {a['city']}")

    shared_interests = sorted(set(a.get("interests") or []) & set(b.get("interests") or []))
    if shared_interests:
        top = shared_interests[:3]
        factors.append("you both enjoy " + ", ".join(top))

    aligned = [r["label"] for r in blueprint_comparison(a, b) if r["aligned"]]
    if len(aligned) >= 2:
        factors.append("you're aligned on " + " and ".join(aligned[:2]))

    shared_values = sorted(set(a.get("values") or []) & set(b.get("values") or []))
    if shared_values:
        factors.append("you share a focus on " + ", ".join(shared_values[:2]))

    if personality_similarity(a, b) >= 0.75:
        factors.append("your temperaments fit well")

    if conflict_compat(a, b) >= 0.8:
        factors.append("you handle conflict in compatible ways")

    if not factors:
        factors.append("you overlap on several of your answers")

    chosen = factors[:3]
    if len(chosen) == 1:
        sentence = f"You matched because {chosen[0]}."
    else:
        sentence = (
            "You matched because "
            + ", ".join(chosen[:-1])
            + f", and {chosen[-1]}."
        )
    return sentence, factors
