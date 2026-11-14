"""Hidden "true" compatibility between two users.

This is the *ground truth* the interaction simulator samples from — NOT the
model the app uses to rank. Keeping them separate lets the evaluation notebooks
(Phase 6) measure how well the learned recommender recovers this signal.

Returns a score in [0, 1]. Pure function of the two users' attributes.
"""

from __future__ import annotations

from typing import Iterable

WEIGHTS = {
    "blueprint": 0.30,
    "values": 0.15,
    "interests": 0.15,
    "personality": 0.15,
    "age": 0.10,
    "timeline": 0.10,
    "intent": 0.05,
}

_TIMELINE_ORDER = {
    "within_1_year": 0,
    "one_to_three_years": 1,
    "three_to_five_years": 2,
    "exploring": 3,
}


def _jaccard(a: Iterable[str], b: Iterable[str]) -> float:
    sa, sb = set(a), set(b)
    if not sa and not sb:
        return 0.0
    union = sa | sb
    return len(sa & sb) / len(union) if union else 0.0


def _blueprint_alignment(a, b) -> float:
    fields = a.blueprint.keys()
    if not fields:
        return 0.0
    same = sum(1 for f in fields if a.blueprint.get(f) == b.blueprint.get(f))
    return same / len(fields)


def _personality_similarity(a, b) -> float:
    keys = a.big5.keys()
    if not keys:
        return 0.0
    diff = sum(abs(a.big5[k] - b.big5[k]) for k in keys) / len(keys)
    return 1.0 - diff / 4.0  # big5 on a 1-5 scale → max diff 4


def _age_closeness(a, b) -> float:
    return 1.0 - min(abs(a.age - b.age), 15) / 15.0


def _timeline_alignment(a, b) -> float:
    da = _TIMELINE_ORDER.get(a.marriage_timeline, 3)
    db = _TIMELINE_ORDER.get(b.marriage_timeline, 3)
    gap = abs(da - db)
    return {0: 1.0, 1: 0.6, 2: 0.3}.get(gap, 0.2)


def true_compatibility(a, b) -> float:
    score = (
        WEIGHTS["blueprint"] * _blueprint_alignment(a, b)
        + WEIGHTS["values"] * _jaccard(a.values, b.values)
        + WEIGHTS["interests"] * _jaccard(a.interests, b.interests)
        + WEIGHTS["personality"] * _personality_similarity(a, b)
        + WEIGHTS["age"] * _age_closeness(a, b)
        + WEIGHTS["timeline"] * _timeline_alignment(a, b)
        + WEIGHTS["intent"] * (1.0 if a.relationship_intent == b.relationship_intent else 0.5)
    )
    return max(0.0, min(1.0, score))


def mutually_eligible(a, b) -> bool:
    """Hard gender/orientation compatibility (same check as Phase 5 SQL filters)."""
    return b.gender in a.interested_in and a.gender in b.interested_in
