"""Fake-profile anomaly detection (CLAUDE F13).

An IsolationForest learns what "normal" profiles+behaviour look like and scores
outliers. Features are intentionally simple and explainable: profile
completeness + a few behavioural ratios (e.g. someone who likes *everyone*
indiscriminately, or has an empty profile, looks anomalous).

Trained unsupervised on the seed users; evaluated (ROC-AUC) against synthetic
fakes in the safety notebook.
"""

from __future__ import annotations

import os
from typing import Dict, List, Tuple

FEATURE_NAMES = [
    "bio_len", "n_interests", "age", "likes_sent",
    "sent_like_ratio", "reciprocity",
]


def features_from(stats: dict) -> List[float]:
    likes_sent = stats.get("likes_sent", 0)
    passes_sent = stats.get("passes_sent", 0)
    sent_total = likes_sent + passes_sent
    return [
        float(stats.get("bio_len", 0)),
        float(stats.get("n_interests", 0)),
        float(stats.get("age", 0)),
        float(likes_sent),
        float(likes_sent / sent_total) if sent_total else 0.0,
        float(stats.get("mutual", 0) / likes_sent) if likes_sent else 0.0,
    ]


class FraudModel:
    def __init__(self, pipeline=None):
        self.pipeline = pipeline

    def fit(self, X: List[List[float]]) -> "FraudModel":
        from sklearn.ensemble import IsolationForest
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import StandardScaler

        self.pipeline = Pipeline([
            ("scale", StandardScaler()),
            ("iso", IsolationForest(n_estimators=200, contamination=0.05, random_state=42)),
        ])
        self.pipeline.fit(X)
        return self

    def score(self, feats: List[float]) -> dict:
        if self.pipeline is None:
            return {"anomaly_score": 0.0, "is_anomaly": False, "available": False}
        # decision_function: higher = more normal. Flip so higher = more suspicious.
        df = float(self.pipeline.decision_function([feats])[0])
        is_anom = int(self.pipeline.predict([feats])[0]) == -1
        return {"anomaly_score": round(-df, 4), "is_anomaly": bool(is_anom), "available": True}

    def save(self, path: str) -> None:
        import joblib

        os.makedirs(os.path.dirname(path), exist_ok=True)
        joblib.dump(self.pipeline, path)

    @classmethod
    def load(cls, path: str) -> "FraudModel":
        import joblib

        return cls(joblib.load(path))


def seed_feature_rows(
    users_by_id: Dict[str, dict],
    interactions: List[Tuple[str, str, str]],
) -> Tuple[List[List[float]], List[str]]:
    """Build per-user feature rows from seed users + interactions."""
    likes_sent: Dict[str, int] = {}
    passes_sent: Dict[str, int] = {}
    like_pairs = set()
    for a, b, t in interactions:
        if t == "like":
            likes_sent[a] = likes_sent.get(a, 0) + 1
            like_pairs.add((a, b))
        else:
            passes_sent[a] = passes_sent.get(a, 0) + 1
    mutual: Dict[str, int] = {}
    for a, b in like_pairs:
        if (b, a) in like_pairs:
            mutual[a] = mutual.get(a, 0) + 1

    rows, ids = [], []
    for uid, u in users_by_id.items():
        stats = {
            "bio_len": len(u.get("bio") or ""),
            "n_interests": len(u.get("interests") or []),
            "age": u.get("age") or 0,
            "likes_sent": likes_sent.get(uid, 0),
            "passes_sent": passes_sent.get(uid, 0),
            "mutual": mutual.get(uid, 0),
        }
        rows.append(features_from(stats))
        ids.append(uid)
    return rows, ids


def make_synthetic_fakes(n: int = 200, seed: int = 0) -> List[List[float]]:
    """Fakes: empty-ish profile, indiscriminate liking, ~no reciprocity."""
    import random

    rng = random.Random(seed)
    fakes = []
    for _ in range(n):
        fakes.append(features_from({
            "bio_len": rng.randint(0, 15),
            "n_interests": rng.randint(0, 1),
            "age": rng.choice([18, 19, 99, 0]),
            "likes_sent": rng.randint(150, 400),   # likes almost everyone
            "passes_sent": rng.randint(0, 5),
            "mutual": 0,
        }))
    return fakes
