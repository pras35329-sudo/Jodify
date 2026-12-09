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
    "age_gap",
    "same_city",
    "target_popularity",
]


def _jaccard(a, b) -> float:
    sa, sb = set(a or []), set(b or [])
    u = sa | sb
    return len(sa & sb) / len(u) if u else 0.0


def pair_features(a: dict, b: dict, target_popularity: float = 0.0) -> List[float]:
    """Directional features for "does A like B" (b is the target).

    Note: a "hard blueprint clashes" count was tried and dropped — trained on
    the synthetic interactions it got a POSITIVE coefficient (an artefact of the
    synthetic ground truth, and collinear with `blueprint`). Hard clashes are
    penalised in scoring.compatibility instead, where the direction is fixed.
    """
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

    def __init__(self, clf=None, feature_means: Optional[List[float]] = None):
        self.clf = clf
        self.feature_means = feature_means  # SHAP background (training means)

    # --- training ---
    def fit(self, X: List[List[float]], y: List[int]) -> "ReciprocalModel":
        from sklearn.linear_model import LogisticRegression

        clf = LogisticRegression(max_iter=1000, class_weight="balanced")
        clf.fit(X, y)
        self.clf = clf
        n = len(X)
        self.feature_means = [sum(row[j] for row in X) / n for j in range(len(X[0]))]
        return self

    # --- explainability (SHAP) ---
    def shap_values(self, a: dict, b: dict, target_popularity: float = 0.0) -> Optional[Dict]:
        """Exact SHAP values for "does A like B", in log-odds.

        For a linear model f(x) = β₀ + β·x with independent features, the SHAP
        value of feature i is φᵢ = βᵢ · (xᵢ − E[xᵢ]) (Lundberg & Lee 2017; this
        is what shap.LinearExplainer computes). They sum exactly to
        f(x) − E[f(x)], so every point of the score is attributed.
        """
        if self.clf is None or self.feature_means is None:
            return None
        x = pair_features(a, b, target_popularity)
        beta = self.clf.coef_[0]
        if len(beta) != len(x):
            return None
        phi = {name: float(beta[i] * (x[i] - self.feature_means[i])) for i, name in enumerate(FEATURE_NAMES)}
        base = float(self.clf.intercept_[0] + sum(beta[i] * self.feature_means[i] for i in range(len(x))))
        return {"values": phi, "base_log_odds": base, "log_odds": base + sum(phi.values())}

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
        joblib.dump({"clf": self.clf, "feature_means": self.feature_means}, path)

    @classmethod
    def load(cls, path: str) -> "ReciprocalModel":
        import joblib

        obj = joblib.load(path)
        if isinstance(obj, dict):  # current format
            return cls(obj["clf"], obj.get("feature_means"))
        return cls(obj)  # older files stored only the classifier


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
