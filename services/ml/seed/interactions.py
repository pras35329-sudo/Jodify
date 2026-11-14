"""Interaction simulator.

Each user sees a candidate pool of gender/orientation-eligible others and
likes/passes based on hidden true compatibility + a latent "attractiveness"
(popularity) + noise. Mutual likes can lead to a reply.

Outputs feed:
  - the collaborative-filtering + reciprocal models (Phase 6)
  - the fairness analysis (attractiveness creates exposure inequality on purpose)

Deterministic given a seed.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np

from .compatibility import mutually_eligible, true_compatibility


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


@dataclass
class SimResult:
    interactions: List[Tuple[int, int, str]]  # (actor_seed, target_seed, 'like'|'pass')
    replies: List[Tuple[int, int]]            # (a_seed, b_seed) mutual reply
    stats: dict


def simulate(
    users: list,
    seed: int = 42,
    pool_size: int = 40,
    like_sharpness: float = 6.0,
    attractiveness_weight: float = 2.0,
    noise: float = 0.6,
) -> SimResult:
    rng = np.random.default_rng(seed + 1)
    by_id = {u.seed_id: u for u in users}

    # Latent popularity in [0,1]; Beta(2,5) is right-skewed so a few are very
    # popular — this is what the exposure-fairness re-ranking must counteract.
    attractiveness: Dict[int, float] = {
        u.seed_id: float(rng.beta(2, 5)) for u in users
    }

    # Index users by gender so we don't scan all pairs.
    by_gender: Dict[str, list] = defaultdict(list)
    for u in users:
        by_gender[u.gender].append(u)

    interactions: List[Tuple[int, int, str]] = []
    liked: set[Tuple[int, int]] = set()  # (actor, target) pairs where actor liked

    for actor in users:
        # Eligible candidates: desired genders who are also interested in actor.
        pool = [
            c
            for g in actor.interested_in
            for c in by_gender.get(g, [])
            if c.seed_id != actor.seed_id and actor.gender in c.interested_in
        ]
        if not pool:
            continue
        if len(pool) > pool_size:
            idx = rng.choice(len(pool), size=pool_size, replace=False)
            pool = [pool[i] for i in idx]

        for cand in pool:
            compat = true_compatibility(actor, cand)
            logit = (
                like_sharpness * (compat - 0.55)
                + attractiveness_weight * (attractiveness[cand.seed_id] - 0.3)
                + rng.normal(0, noise)
            )
            if rng.random() < _sigmoid(logit):
                interactions.append((actor.seed_id, cand.seed_id, "like"))
                liked.add((actor.seed_id, cand.seed_id))
            else:
                interactions.append((actor.seed_id, cand.seed_id, "pass"))

    # Replies: on a mutual like, a reply happens with prob rising in compatibility.
    replies: List[Tuple[int, int]] = []
    seen: set[Tuple[int, int]] = set()
    for a, b in liked:
        if (b, a) in liked:
            key = (min(a, b), max(a, b))
            if key in seen:
                continue
            seen.add(key)
            compat = true_compatibility(by_id[a], by_id[b])
            if rng.random() < 0.3 + 0.6 * compat:
                replies.append(key)

    n_like = sum(1 for _, _, t in interactions if t == "like")
    stats = {
        "interactions": len(interactions),
        "likes": n_like,
        "passes": len(interactions) - n_like,
        "like_rate": round(n_like / len(interactions), 4) if interactions else 0,
        "mutual_matches": len(seen),
        "replies": len(replies),
    }
    return SimResult(interactions=interactions, replies=replies, stats=stats)


def write_interactions(result: SimResult, out_dir) -> None:
    import csv
    from pathlib import Path

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    with (out / "seed_interactions.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["actor_seed_id", "target_seed_id", "type"])
        w.writerows(result.interactions)
    with (out / "seed_replies.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["a_seed_id", "b_seed_id"])
        w.writerows(result.replies)
