"""Compatibility scoring + explainability (CLAUDE §5) — v3.

This is the APP's ranker (what we show users), distinct from the hidden
ground-truth in seed/compatibility.py. It combines structured signals:

  Life Blueprint, life goals (timeline/kids/intent), values, interests,
  financial, conflict style, personality, and semantic bio similarity.

FAIRNESS: religion, caste/community, and skin tone are NEVER inputs here.

v3 changes (each grounded in research or a logic bug found in the audit):

* Blueprint: per-field compatibility tables + importance weights instead of
  exact-match. "Flexible"/"open" answers are compatible with most options, and
  "caring for parents" is resolved from each person's point of view
  (A: "my side" + B: "their side" = both mean A's parents = AGREE).
  Severe clashes on important fields apply a penalty (CLAUDE F2: "heavy
  mismatches lower the score").
* Conflict style: Gottman's longitudinal typology (validating, volatile and
  conflict-avoiding couples are all stable; mismatched engagement styles are
  not). The worst pairing is volatile × avoidant — the demand–withdraw pattern.
* Personality: Dyrenforth et al. (2010, JPSP) found couple *similarity*
  explains < 0.5% of relationship satisfaction, so its weight drops (0.13→0.06).
  We deliberately do NOT reward "desirable" partner traits (e.g. low
  neuroticism) — that would systematically down-rank people with anxiety,
  which conflicts with the platform's inclusion goals.
* Interests: IDF-weighted overlap — sharing "bouldering" says more than
  sharing "music" (classic information-retrieval weighting).
* Life goals: timeline / kids / intent are scored softly (hard filters only
  remove the extremes), since they are top real-world dealbreakers.

All functions are pure and operate on plain dicts so they're easy to unit-test
and to explain in a viva.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

# Component weights (sum to 1). Missing components are dropped and the rest
# renormalised (e.g. no embeddings → no bio_semantic).
WEIGHTS = {
    "blueprint": 0.24,
    "life_goals": 0.14,
    "values": 0.10,
    "interests": 0.12,
    "bio_semantic": 0.14,
    "financial": 0.10,
    "conflict": 0.10,
    "personality": 0.06,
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

# How much each blueprint question matters when it clashes (0..1).
BLUEPRINT_IMPORTANCE = {
    "career_after_marriage": 1.0,
    "living_arrangement": 0.9,
    "caring_for_parents": 0.9,
    "chores_split": 0.8,
    "finances": 0.7,
    "relocation": 0.6,
    "surname_change": 0.3,
}

# Pairwise compatibility tables (symmetric). Unlisted equal pairs score 1.0,
# unlisted different pairs fall back to _BP_DEFAULT.
_BP_DEFAULT = 0.5
_BP_TABLES: Dict[str, Dict[Tuple[str, str], float]] = {
    "career_after_marriage": {
        ("both_work", "one_partner_home"): 0.0,
        ("both_work", "flexible"): 0.8,
        ("one_partner_home", "flexible"): 0.75,
    },
    "living_arrangement": {
        ("nuclear", "joint"): 0.1,
        ("nuclear", "near_family"): 0.7,
        ("joint", "near_family"): 0.6,
        ("flexible", "nuclear"): 0.8,
        ("flexible", "joint"): 0.75,
        ("flexible", "near_family"): 0.85,
    },
    "chores_split": {
        ("equal", "by_preference"): 0.7,
        ("equal", "hire_help"): 0.7,
        ("by_preference", "hire_help"): 0.75,
    },
    "finances": {
        ("joint", "separate"): 0.3,
        ("joint", "hybrid"): 0.7,
        ("separate", "hybrid"): 0.7,
    },
    "relocation": {
        ("yes", "no"): 0.2,
        ("yes", "open"): 0.85,
        ("no", "open"): 0.85,
    },
    "surname_change": {
        ("yes", "no"): 0.5,
        ("either", "yes"): 0.9,
        ("either", "no"): 0.9,
        ("not_applicable", "yes"): 1.0,
        ("not_applicable", "no"): 1.0,
        ("not_applicable", "either"): 1.0,
    },
}

# Severe clash on an important field → overall score multiplied by this.
HARD_CONFLICT_PENALTY = 0.85
HARD_CONFLICT_MAX_COMPAT = 0.2
HARD_CONFLICT_MIN_IMPORTANCE = 0.8


def _parents_compat(a: str, b: str) -> float:
    """Caring for parents, resolved from each person's point of view.

    "my_side" for A and "their_side" for B both mean A's parents → agreement.
    Both saying "my_side" means each expects their OWN parents → conflict.
    """
    if a == b == "shared_both_sides":
        return 1.0
    if "discuss" in (a, b):
        return 0.8
    pair = {a, b}
    if pair == {"my_side", "their_side"}:
        return 1.0                      # same household, same expectation
    if a == b == "my_side":
        return 0.2                      # each wants their own parents
    if a == b == "their_side":
        return 0.4                      # each defers to the other's parents
    if "shared_both_sides" in pair:
        return 0.55                     # one wants shared, other one-sided
    return _BP_DEFAULT


def field_compat(field: str, a: Optional[str], b: Optional[str]) -> Optional[float]:
    """Compatibility of two answers to one blueprint question (None if unanswered)."""
    if not a or not b:
        return None
    if field == "caring_for_parents":
        return _parents_compat(a, b)
    if a == b:
        return 1.0
    table = _BP_TABLES.get(field, {})
    if (a, b) in table:
        return table[(a, b)]
    if (b, a) in table:
        return table[(b, a)]
    if "flexible" in (a, b) or "open" in (a, b) or "either" in (a, b):
        return 0.8
    return _BP_DEFAULT


# --- Conflict style (Gottman) -----------------------------------------------
# Gottman's 5-type study (73 couples, 4 years): validating, volatile and
# conflict-avoiding couples were all STABLE — what predicted instability was a
# mismatch in how partners engage. Our questionnaire's "volatile" answers
# include escalation ("snap back", "dig in"), and we cannot measure the high
# positive affect that keeps Gottman's volatile couples stable, so
# volatile×volatile is scored moderate rather than high.
_CONFLICT_STYLES = ("collaborative", "validating", "avoidant", "volatile")
_CONFLICT = {
    ("collaborative", "collaborative"): 1.0,
    ("collaborative", "validating"): 0.95,
    ("validating", "validating"): 0.95,
    ("avoidant", "avoidant"): 0.75,
    ("volatile", "volatile"): 0.6,
    ("collaborative", "volatile"): 0.6,
    ("collaborative", "avoidant"): 0.55,
    ("validating", "avoidant"): 0.55,
    ("validating", "volatile"): 0.55,
    ("avoidant", "volatile"): 0.15,     # demand–withdraw: the riskiest mix
}

# Trait weights for personality similarity: similarity matters most where it
# shapes daily life together (openness ↔ shared activities/values,
# conscientiousness ↔ household routines).
_TRAIT_WEIGHTS = {
    "openness": 0.3,
    "conscientiousness": 0.3,
    "extraversion": 0.2,
    "agreeableness": 0.1,
    "calmness": 0.1,
}

_TIMELINE_ORDER = {"within_1_year": 0, "one_to_three_years": 1, "three_to_five_years": 2, "exploring": 3}
_KIDS = {
    ("want", "want"): 1.0,
    ("childfree", "childfree"): 1.0,
    ("want", "childfree"): 0.0,
    ("open", "open"): 0.9,
    ("unsure", "unsure"): 0.8,
    ("want", "open"): 0.8,
    ("childfree", "open"): 0.6,
    ("want", "unsure"): 0.6,
    ("childfree", "unsure"): 0.6,
    ("open", "unsure"): 0.8,
}

# Population interest frequencies for IDF weighting (set by the matching
# pipeline from all profiles; empty → plain Jaccard).
_INTEREST_IDF: Dict[str, float] = {}
_IDF_DEFAULT = 1.0


def set_interest_idf(doc_freq: Dict[str, int], n_docs: int) -> None:
    """idf(t) = ln((N + 1) / (df(t) + 1)) + 1  (smoothed, always > 0)."""
    global _INTEREST_IDF, _IDF_DEFAULT
    _INTEREST_IDF = {t: math.log((n_docs + 1) / (df + 1)) + 1 for t, df in doc_freq.items()}
    _IDF_DEFAULT = math.log(n_docs + 1) + 1  # unseen tag = maximally rare


def _jaccard(a, b) -> float:
    sa, sb = set(a or []), set(b or [])
    union = sa | sb
    return len(sa & sb) / len(union) if union else 0.0


def _conflict_pair(x: str, y: str) -> float:
    return _CONFLICT.get((x, y)) or _CONFLICT.get((y, x)) or 0.5


def cosine_raw(a: Optional[List[float]], b: Optional[List[float]]) -> Optional[float]:
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return None
    return dot / (na * nb)


def cosine(a: Optional[List[float]], b: Optional[List[float]]) -> Optional[float]:
    """Cosine mapped [-1,1] → [0,1] (used for MMR diversity)."""
    c = cosine_raw(a, b)
    return None if c is None else max(0.0, min(1.0, (c + 1) / 2))


def semantic_similarity(a: Optional[List[float]], b: Optional[List[float]]) -> Optional[float]:
    """Calibrated bio similarity in [0,1].

    Sentence-embedding cosines between dating bios mostly fall in 0.1–0.7, so
    the naive (c+1)/2 mapping squeezes them into 0.55–0.85 and the component
    barely discriminates. We stretch that working range to the full [0,1].
    """
    c = cosine_raw(a, b)
    if c is None:
        return None
    return max(0.0, min(1.0, (c - 0.1) / 0.6))


# --- Component scorers ------------------------------------------------------
def blueprint_alignment(a: dict, b: dict) -> float:
    """Importance-weighted mean of per-field compatibility."""
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    num = den = 0.0
    for field, imp in BLUEPRINT_IMPORTANCE.items():
        c = field_compat(field, ba.get(field), bb.get(field))
        if c is None:
            continue
        num += imp * c
        den += imp
    return num / den if den else 0.0


def hard_conflicts(a: dict, b: dict) -> List[str]:
    """Blueprint fields where the two people seriously clash on something big."""
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    out = []
    for field, imp in BLUEPRINT_IMPORTANCE.items():
        c = field_compat(field, ba.get(field), bb.get(field))
        if c is not None and c <= HARD_CONFLICT_MAX_COMPAT and imp >= HARD_CONFLICT_MIN_IMPORTANCE:
            out.append(field)
    return out


def personality_similarity(a: dict, b: dict) -> float:
    pa, pb = a.get("big5") or {}, b.get("big5") or {}
    keys = [k for k in pa if k in pb]
    if not keys:
        return 0.0
    num = den = 0.0
    for k in keys:
        w = _TRAIT_WEIGHTS.get(k, 0.1)
        num += w * (1.0 - abs(pa[k] - pb[k]) / 4.0)  # 1–5 Likert
        den += w
    return num / den


def interest_overlap(a: dict, b: dict) -> float:
    """IDF-weighted Jaccard: Σ idf(shared) / Σ idf(union)."""
    sa, sb = set(a.get("interests") or []), set(b.get("interests") or [])
    union = sa | sb
    if not union:
        return 0.0
    if not _INTEREST_IDF:
        return len(sa & sb) / len(union)
    w = lambda t: _INTEREST_IDF.get(t, _IDF_DEFAULT)  # noqa: E731
    return sum(w(t) for t in sa & sb) / sum(w(t) for t in union)


def life_goals(a: dict, b: dict) -> Optional[float]:
    """Soft agreement on marriage timeline, kids and relationship intent."""
    parts: List[float] = []
    ta, tb = _TIMELINE_ORDER.get(a.get("marriage_timeline")), _TIMELINE_ORDER.get(b.get("marriage_timeline"))
    if ta is not None and tb is not None:
        parts.append(1.0 - abs(ta - tb) / 3.0)
    ka, kb = a.get("kids"), b.get("kids")
    if ka and kb:
        parts.append(_KIDS.get((ka, kb), _KIDS.get((kb, ka), 0.6)))
    ia, ib = a.get("relationship_intent"), b.get("relationship_intent")
    if ia and ib:
        parts.append(1.0 if ia == ib else 0.7)
    return sum(parts) / len(parts) if parts else None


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
        "interests": interest_overlap(a, b),
        "financial": financial_compat(a, b),
        "conflict": conflict_compat(a, b),
    }
    lg = life_goals(a, b)
    if lg is not None:
        comps["life_goals"] = lg
    bio = semantic_similarity(a.get("bio_embedding"), b.get("bio_embedding"))
    if bio is not None:
        comps["bio_semantic"] = bio

    active = {k: WEIGHTS[k] for k in comps}
    total_w = sum(active.values())
    score = sum(comps[k] * active[k] for k in comps) / total_w if total_w else 0.0
    # F2: each serious clash on an important life question lowers the score.
    score *= HARD_CONFLICT_PENALTY ** len(hard_conflicts(a, b))
    return max(0.0, min(1.0, score)), comps


# --- F2: blueprint comparison (aligned / flexible / worth discussing) --------
def blueprint_comparison(a: dict, b: dict) -> List[dict]:
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    rows = []
    for field, label in BLUEPRINT_FIELDS.items():
        c = field_compat(field, ba.get(field), bb.get(field))
        if c is None:
            continue
        status = "aligned" if c >= 0.9 else "flexible" if c >= 0.6 else "mismatch"
        rows.append(
            {
                "field": field,
                "label": label,
                "a": ba[field],
                "b": bb[field],
                "compat": round(c, 2),
                "status": status,
                "aligned": status != "mismatch",
            }
        )
    return rows


# --- F18: explanation -------------------------------------------------------
_KIDS_PHRASE = {"want": "you both want kids", "childfree": "you're both happily childfree"}


def explanation(a: dict, b: dict) -> Tuple[str, List[str]]:
    """Return (sentence, factor list). Deterministic; LLM phrasing is optional."""
    factors: List[str] = []

    if a.get("city") and a.get("city") == b.get("city"):
        factors.append(f"you're both in {a['city']}")

    if a.get("kids") and a.get("kids") == b.get("kids") and a["kids"] in _KIDS_PHRASE:
        factors.append(_KIDS_PHRASE[a["kids"]])

    shared_interests = sorted(
        set(a.get("interests") or []) & set(b.get("interests") or []),
        key=lambda t: -_INTEREST_IDF.get(t, _IDF_DEFAULT),  # rarest first
    )
    if shared_interests:
        factors.append("you both enjoy " + ", ".join(shared_interests[:3]))

    aligned = [r["label"] for r in blueprint_comparison(a, b) if r["status"] == "aligned"]
    if len(aligned) >= 2:
        factors.append("you agree on " + " and ".join(aligned[:2]))

    if a.get("marriage_timeline") and a.get("marriage_timeline") == b.get("marriage_timeline"):
        factors.append("you're on the same timeline")

    shared_values = sorted(set(a.get("values") or []) & set(b.get("values") or []))
    if shared_values:
        factors.append("you share a focus on " + ", ".join(v.replace("_", " ") for v in shared_values[:2]))

    if conflict_compat(a, b) >= 0.85:
        factors.append("you handle disagreements in compatible ways")

    if not factors:
        factors.append("you overlap on several of your answers")

    chosen = factors[:3]
    if len(chosen) == 1:
        sentence = f"You matched because {chosen[0]}."
    else:
        sentence = "You matched because " + ", ".join(chosen[:-1]) + f", and {chosen[-1]}."
    return sentence, factors


def worth_discussing(a: dict, b: dict) -> List[str]:
    """Honest, non-judgemental notes on where two people differ (shown on the card)."""
    notes: List[str] = []
    for r in blueprint_comparison(a, b):
        if r["status"] == "mismatch":
            notes.append(r["label"])
    ca, cb = a.get("conflict") or {}, b.get("conflict") or {}
    styles_a, styles_b = set(ca.values()), set(cb.values())
    if ("volatile" in styles_a and "avoidant" in styles_b) or ("avoidant" in styles_a and "volatile" in styles_b):
        notes.append("how you each handle disagreements (one engages, one steps back)")
    ka, kb = a.get("kids"), b.get("kids")
    if ka and kb and _KIDS.get((ka, kb), _KIDS.get((kb, ka), 1.0)) < 0.7:
        notes.append("plans for kids")
    return notes[:3]
