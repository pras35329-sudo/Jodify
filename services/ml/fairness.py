"""Fairness re-ranking (CLAUDE §5.1 step 5).

Two concerns:
  1. Diversity — don't show five near-identical profiles. MMR (Maximal Marginal
     Relevance) trades off relevance against similarity to already-picked items.
  2. Exposure fairness — popular profiles shouldn't crowd out everyone else.
     We boost under-exposed candidates and track the exposure Gini coefficient
     (0 = perfectly equal exposure, 1 = maximally unequal).
"""

from __future__ import annotations

from typing import Callable, Dict, List, Optional


def gini(values: List[float]) -> float:
    """Gini coefficient of a list of non-negative values (e.g. exposure counts)."""
    xs = sorted(float(v) for v in values)
    n = len(xs)
    if n == 0:
        return 0.0
    total = sum(xs)
    if total == 0:
        return 0.0
    # Mean absolute difference formulation via sorted cumulative sum.
    cum = 0.0
    for i, x in enumerate(xs, start=1):
        cum += i * x
    return (2 * cum) / (n * total) - (n + 1) / n


def mmr_rerank(
    candidates: List[str],
    relevance: Dict[str, float],
    similarity: Callable[[str, str], float],
    lambda_: float = 0.7,
    k: Optional[int] = None,
) -> List[str]:
    """Greedy MMR. lambda_=1 → pure relevance; lower → more diversity."""
    k = k or len(candidates)
    remaining = list(candidates)
    selected: List[str] = []
    while remaining and len(selected) < k:
        best, best_score = None, float("-inf")
        for c in remaining:
            div = max((similarity(c, s) for s in selected), default=0.0)
            score = lambda_ * relevance.get(c, 0.0) - (1 - lambda_) * div
            if score > best_score:
                best, best_score = c, score
        selected.append(best)  # type: ignore[arg-type]
        remaining.remove(best)  # type: ignore[arg-type]
    return selected


def exposure_adjusted_scores(
    relevance: Dict[str, float],
    exposure: Dict[str, int],
    strength: float = 0.15,
) -> Dict[str, float]:
    """Down-weight already over-exposed candidates so less-seen ones surface.

    multiplier = 1 / (1 + strength * exposure_count). Keeps relevance ordering
    mostly intact while giving the long tail a fair chance.
    """
    return {
        c: rel / (1.0 + strength * exposure.get(c, 0))
        for c, rel in relevance.items()
    }


def fair_rerank(
    candidates: List[str],
    relevance: Dict[str, float],
    similarity: Callable[[str, str], float],
    exposure: Optional[Dict[str, int]] = None,
    lambda_: float = 0.7,
    exposure_strength: float = 0.15,
    k: Optional[int] = None,
) -> List[str]:
    """Combine exposure fairness + MMR diversity, then take top-k."""
    rel = relevance
    if exposure:
        rel = exposure_adjusted_scores(relevance, exposure, exposure_strength)
    return mmr_rerank(candidates, rel, similarity, lambda_=lambda_, k=k)
