"""Gale–Shapley stable matching (CLAUDE §5.1 step 6).

Classic deferred-acceptance: proposers propose down their preference lists;
acceptors hold their best offer so far. The result is stable — no two people
both prefer each other over their assigned partner (no "blocking pair").

We use it on the re-ranked preference lists to form the daily curated batch.
`is_stable` lets the evaluation notebook verify there are no blocking pairs.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple


def gale_shapley(
    proposer_prefs: Dict[str, List[str]],
    acceptor_prefs: Dict[str, List[str]],
) -> Dict[str, str]:
    """Return a stable matching as {proposer: acceptor} (and vice-versa implied).

    Preference lists need not be complete; unlisted partners are unacceptable.
    """
    free = list(proposer_prefs.keys())
    next_choice: Dict[str, int] = {p: 0 for p in proposer_prefs}
    # acceptor -> its ranking lookup for O(1) preference comparison
    rank: Dict[str, Dict[str, int]] = {
        a: {p: i for i, p in enumerate(prefs)} for a, prefs in acceptor_prefs.items()
    }
    held: Dict[str, str] = {}  # acceptor -> current proposer

    while free:
        p = free.pop(0)
        prefs = proposer_prefs[p]
        if next_choice[p] >= len(prefs):
            continue  # exhausted list; stays unmatched
        a = prefs[next_choice[p]]
        next_choice[p] += 1

        # a won't accept someone not on its list
        if a not in rank or p not in rank[a]:
            free.append(p)
            continue

        current = held.get(a)
        if current is None:
            held[a] = p
        elif rank[a][p] < rank[a][current]:
            held[a] = p
            free.append(current)  # dumped proposer becomes free again
        else:
            free.append(p)  # rejected; keep proposing

    return {p: a for a, p in held.items()}


def blocking_pairs(
    matching: Dict[str, str],
    proposer_prefs: Dict[str, List[str]],
    acceptor_prefs: Dict[str, List[str]],
) -> List[Tuple[str, str]]:
    """Return all (proposer, acceptor) pairs that would both rather be together."""
    acc_rank = {
        a: {p: i for i, p in enumerate(prefs)} for a, prefs in acceptor_prefs.items()
    }
    partner_of_acceptor = {a: p for p, a in matching.items()}
    blocks: List[Tuple[str, str]] = []

    for p, prefs in proposer_prefs.items():
        cur_a: Optional[str] = matching.get(p)
        cur_idx = prefs.index(cur_a) if cur_a in prefs else len(prefs)
        # acceptors p prefers over their current partner
        for a in prefs[:cur_idx]:
            if a not in acc_rank or p not in acc_rank[a]:
                continue
            a_partner = partner_of_acceptor.get(a)
            # a is free, or prefers p over its current partner → blocking
            if a_partner is None or acc_rank[a][p] < acc_rank[a].get(a_partner, 1 << 30):
                blocks.append((p, a))
    return blocks


def is_stable(
    matching: Dict[str, str],
    proposer_prefs: Dict[str, List[str]],
    acceptor_prefs: Dict[str, List[str]],
) -> bool:
    return not blocking_pairs(matching, proposer_prefs, acceptor_prefs)
