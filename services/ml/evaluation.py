"""Ranking metrics for the matching evaluation notebook (CLAUDE §8).

All functions take a ranked list of recommended ids and a set/dict describing
what was actually relevant (e.g. the user later liked, or it was a mutual match).
"""

from __future__ import annotations

import math
from typing import Dict, Iterable, List, Sequence, Set


def precision_at_k(recommended: Sequence[str], relevant: Set[str], k: int) -> float:
    if k == 0:
        return 0.0
    topk = recommended[:k]
    hits = sum(1 for r in topk if r in relevant)
    return hits / k


def recall_at_k(recommended: Sequence[str], relevant: Set[str], k: int) -> float:
    if not relevant:
        return 0.0
    topk = recommended[:k]
    hits = sum(1 for r in topk if r in relevant)
    return hits / len(relevant)


def dcg_at_k(recommended: Sequence[str], gains: Dict[str, float], k: int) -> float:
    total = 0.0
    for i, r in enumerate(recommended[:k]):
        g = gains.get(r, 0.0)
        total += g / math.log2(i + 2)  # rank 1 → /log2(2)=1
    return total


def ndcg_at_k(recommended: Sequence[str], gains: Dict[str, float], k: int) -> float:
    ideal = sorted(gains.values(), reverse=True)
    idcg = sum(g / math.log2(i + 2) for i, g in enumerate(ideal[:k]))
    if idcg == 0:
        return 0.0
    return dcg_at_k(recommended, gains, k) / idcg


def reciprocal_hit_rate(recommended: Sequence[str], mutual: Set[str], k: int) -> float:
    """Fraction of the top-k recommendations that became a mutual match."""
    if k == 0:
        return 0.0
    topk = recommended[:k]
    return sum(1 for r in topk if r in mutual) / k


def mean_over_users(per_user: Iterable[float]) -> float:
    vals = list(per_user)
    return sum(vals) / len(vals) if vals else 0.0
