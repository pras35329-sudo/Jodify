"""Exposure-constrained deferred acceptance (ECDA) for the daily batch.

Problem it solves — CONGESTION. If everyone is shown the people *they* rank
highest, a few popular profiles appear in thousands of batches, receive more
likes than they could ever answer, and most of those likes are wasted, while
everyone else is barely seen (Tomita et al. 2023/2024; Kumari et al. 2023).

Approach (simplified from Sekiya et al., 2026, "Integrating Predictive Models
into Two-Sided Recommendations: A Matching-Theoretic Approach", arXiv
2602.19689). Their Theorem 2 shows that, when both sides rank by match
probability, ECDA reduces to a single greedy pass over pairs in descending
order of

    δ(u, v) = P(u likes v) · P(v likes u)          ("match probability")

assigning v to u's batch only while
    * u still has a free slot             (viewer capacity  c, e.g. 5 a day)
    * v's exposure budget isn't used up   (receiver budget  q)

where exposure is measured in EXPECTED LIKES, not head-count:

    load(v) = Σ_{u shown v} w(u, v),   w(u, v) = P(u likes v)

so a popular person can appear in fewer batches, an under-seen person in more.

Differences from the paper (documented for the viva):
  * integral assignment (show / don't show) instead of fractional M_ij;
  * no login-rate term λ — we have no login model yet (λ = 1);
  * a final "fill" pass so nobody gets an empty day (soft budget 2q).
Directed pairs mean this works for any gender/orientation (no bipartite
split is required). The paper does not claim stability for ECDA; we keep
Gale–Shapley (gale_shapley.py) for the stability evaluation.
"""

from __future__ import annotations

import math
from typing import Dict, Iterable, List, Tuple

from fairness import gini

# (viewer u, receiver v, δ(u,v), w(u,v))
Pair = Tuple[str, str, float, float]


def ecda_assign(
    pairs: Iterable[Pair],
    capacity: int = 5,
    budget: float = 2.5,
    fill_budget_factor: float = 2.0,
) -> Dict[str, List[str]]:
    """Return {viewer: [receivers…]} in descending δ order."""
    ranked = sorted(pairs, key=lambda p: (-p[2], p[0], p[1]))  # deterministic ties
    batch: Dict[str, List[str]] = {}
    load: Dict[str, float] = {}

    def try_pass(cap_v: float) -> None:
        for u, v, _d, w in ranked:
            got = batch.setdefault(u, [])
            if len(got) >= capacity or v in got:
                continue
            if load.get(v, 0.0) + w > cap_v:
                continue
            got.append(v)
            load[v] = load.get(v, 0.0) + w

    try_pass(budget)                         # the ECDA greedy (Theorem 2 form)
    try_pass(budget * fill_budget_factor)    # fill: nobody gets an empty day
    return batch


def one_sided_topk(pairs: Iterable[Pair], capacity: int = 5) -> Dict[str, List[str]]:
    """Baseline: every viewer simply gets their top-k by δ (no receiver budget)."""
    by_u: Dict[str, List[Tuple[float, str]]] = {}
    for u, v, d, _w in pairs:
        by_u.setdefault(u, []).append((d, v))
    return {u: [v for _, v in sorted(lst, key=lambda t: (-t[0], t[1]))[:capacity]] for u, lst in by_u.items()}


def batch_metrics(batch: Dict[str, List[str]], pairs: Iterable[Pair]) -> Dict[str, float]:
    """Metrics from the paper's evaluation, adapted.

    expected_matches  Σ δ over shown pairs
    effective_matches Σ δ* with δ* = ((1 − e^(−μ_v)) / μ_v) · δ, where μ_v is the
                      expected matches v receives — discounts likes a congested
                      person can't realistically answer (paper Eq. 3–4)
    likes_gini        inequality of expected likes received (0 = equal)
    exposure_coverage share of receivers shown to at least one person
    """
    info = {(u, v): (d, w) for u, v, d, w in pairs}
    receivers = {v for (_u, v) in info}
    mu: Dict[str, float] = {}
    likes: Dict[str, float] = {r: 0.0 for r in receivers}
    expected = 0.0
    for u, vs in batch.items():
        for v in vs:
            d, w = info.get((u, v), (0.0, 0.0))
            expected += d
            mu[v] = mu.get(v, 0.0) + d
            likes[v] = likes.get(v, 0.0) + w
    effective = 0.0
    for u, vs in batch.items():
        for v in vs:
            d, _ = info.get((u, v), (0.0, 0.0))
            m = mu.get(v, 0.0)
            effective += d * ((1 - math.exp(-m)) / m if m > 0 else 1.0)
    shown = sum(1 for r in receivers if likes.get(r, 0.0) > 0)
    return {
        "expected_matches": round(expected, 3),
        "effective_matches": round(effective, 3),
        "likes_gini": round(gini(list(likes.values())), 4),
        "exposure_coverage": round(shown / len(receivers), 4) if receivers else 0.0,
        "viewers_with_batch": sum(1 for vs in batch.values() if vs),
    }
