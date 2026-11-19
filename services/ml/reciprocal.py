"""Reciprocal "likes" model (CLAUDE §5.1 step 4).

Predicts P(A likes B) from pairwise features, then combines both directions:

    reciprocal_score = harmonic_mean(P(A likes B), P(B likes A))

The harmonic mean punishes one-sided interest — exactly what reciprocal
recommendation wants. Trained (scikit-learn LogisticRegression) on the Speed
Dating dataset + simulated interactions. Logistic regression keeps the model
explainable (coefficients ≈ factor importance), complementing SHAP in §5.2.

Falls back to a compatibility-based estimate when no trained model is present,
so the service runs before training.
"""

from __future__ import annotations

import os
from typing import Dict, List, Optional, Tuple

import scoring

FEATURE_NAMES = [
    "blueprint",
    "values",
    "personality",
    "interests",
    "financial",
    "conflict",
    "bio_semantic",
    "life_goals",
    "hard_conflicts",
    "age_gap",
    "same_city",
    "target_popularity",
]


def _jaccard(a, b) -> float:
    sa, sb = set(a or []), set(b or [])
    u = sa | sb
    return len(sa & sb) / len(u) if u else 0.0


def pair_features(a: dict, b: dict, target_popularity: float = 0.0) -> List[float]:
    """Directional features for "does A like B" (b is the target)."""
    bio = scoring.semantic_similarity(a.get("bio_embedding"), b.get("bio_embedding"))
    lg = scoring.life_goals(a, b)
    age_a, age_b = a.get("age"), b.get("age")
    age_gap = (min(abs(age_a - age_b), 15) / 15.0) if age_a and age_b else 0.5
    same_city = 1.0 if a.get("city") and a.get("city") == b.get("city") else 0.0
    return [
        scoring.blueprint_alignment(a, b),
        _jaccard(a.get("values"), b.get("values")),
        scoring.personality_similarity(a, b),
        scoring.interest_overlap(a, b),
        scoring.financial_compat(a, b),
        scoring.conflict_compat(a, b),
        bio if bio is not None else 0.5,
        lg if lg is not None else 0.5,
        float(len(scoring.hard_conflicts(a, b))),
        age_gap,
        same_city,
        float(target_popularity),
    ]


def harmonic_mean(p: float, q: float) -> float:
    if p + q <= 0:
        return 0.0
    return 2 * p * q / (p + q)


class ReciprocalModel:
    """Thin wrapper around a scikit-learn classifier."""

    def __init__(self, clf=None):
        self.clf = clf

    # --- training ---
    def fit(self, X: List[List[float]], y: List[int]) -> "ReciprocalModel":
        from sklearn.linear_model import LogisticRegression

        clf = LogisticRegression(max_iter=1000, class_weight="balanced")
        clf.fit(X, y)
        self.clf = clf
        return self

    def coefficients(self) -> Dict[str, float]:
        if self.clf is None:
            return {}
        return dict(zip(FEATURE_NAMES, self.clf.coef_[0].tolist()))

    # --- inference ---
    def p_like(self, a: dict, b: dict, target_popularity: float = 0.0) -> float:
        feats = pair_features(a, b, target_popularity)
        # Fallback: no model, or one trained on an older feature set.
        if self.clf is None or getattr(self.clf, "n_features_in_", len(feats)) != len(feats):
            score, _ = scoring.compatibility(a, b)
            return score
        return float(self.clf.predict_proba([feats])[0][1])

    def p_like_batch(self, pairs: List[Tuple[dict, dict, float]]) -> List[float]:
        """Vectorised p_like for many (a, b, target_popularity) triples.

        One predict_proba call instead of thousands — the daily batch scores
        every candidate pair in both directions.
        """
        if not pairs:
            return []
        X = [pair_features(a, b, pop) for a, b, pop in pairs]
        if self.clf is None or getattr(self.clf, "n_features_in_", len(X[0])) != len(X[0]):
            return [scoring.compatibility(a, b)[0] for a, b, _ in pairs]
        return [float(p) for p in self.clf.predict_proba(X)[:, 1]]

    def reciprocal(
        self,
        a: dict,
        b: dict,
        pop_a: float = 0.0,
        pop_b: float = 0.0,
    ) -> float:
        return harmonic_mean(self.p_like(a, b, pop_b), self.p_like(b, a, pop_a))

    # --- persistence ---
    def save(self, path: str) -> None:
        import joblib

        os.makedirs(os.path.dirname(path), exist_ok=True)
        joblib.dump(self.clf, path)

    @classmethod
    def load(cls, path: str) -> "ReciprocalModel":
        import joblib

        return cls(joblib.load(path))


def build_training_set(
    users_by_id: Dict[str, dict],
    interactions: List[Tuple[str, str, str]],
) -> Tuple[List[List[float]], List[int]]:
    """From (actor, target, type) rows → (X, y). y=1 for like, 0 for pass."""
    # Popularity = normalized count of likes each target received.
    pop: Dict[str, int] = {}
    for _, tgt, typ in interactions:
        if typ == "like":
            pop[tgt] = pop.get(tgt, 0) + 1
    max_pop = max(pop.values()) if pop else 1

    X: List[List[float]] = []
    y: List[int] = []
    for actor, target, typ in interactions:
        a, b = users_by_id.get(actor), users_by_id.get(target)
        if not a or not b:
            continue
        X.append(pair_features(a, b, pop.get(target, 0) / max_pop))
        y.append(1 if typ == "like" else 0)
    return X, y
