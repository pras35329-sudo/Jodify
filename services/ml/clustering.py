"""Interest clustering (CLAUDE F14 + §7).

KMeans over multi-hot interest vectors groups users by taste. k is chosen by
silhouette score across a small range. Used to recommend meetups (Phase 11) and
reused for persona clustering (Phase 12).
"""

from __future__ import annotations

from typing import Dict, List, Tuple


def interest_vocab(users: List[dict]) -> List[str]:
    vocab = set()
    for u in users:
        vocab.update(u.get("interests") or [])
    return sorted(vocab)


def _vectors(users: List[dict], vocab: List[str]):
    import numpy as np

    idx = {w: i for i, w in enumerate(vocab)}
    X = np.zeros((len(users), len(vocab)), dtype=float)
    for r, u in enumerate(users):
        for w in u.get("interests") or []:
            if w in idx:
                X[r, idx[w]] = 1.0
    return X


def cluster_users(users: List[dict], k_range: Tuple[int, int] = (2, 8)) -> dict:
    """Return {labels: {user_id: cluster}, k, silhouette, vocab}."""
    import numpy as np
    from sklearn.cluster import KMeans

    ids = [u.get("id") or str(i) for i, u in enumerate(users)]
    vocab = interest_vocab(users)
    if len(users) < 3 or not vocab:
        return {"labels": {uid: 0 for uid in ids}, "k": 1, "silhouette": None, "vocab": vocab}

    X = _vectors(users, vocab)
    kmax = min(k_range[1], len(users) - 1)
    best = None
    try:
        from sklearn.metrics import silhouette_score

        for k in range(max(2, k_range[0]), kmax + 1):
            km = KMeans(n_clusters=k, n_init=10, random_state=42).fit(X)
            # silhouette needs >1 label actually present
            if len(set(km.labels_)) < 2:
                continue
            s = silhouette_score(X, km.labels_)
            if best is None or s > best[0]:
                best = (s, k, km.labels_)
    except Exception:
        best = None

    if best is None:
        km = KMeans(n_clusters=min(3, len(users) - 1), n_init=10, random_state=42).fit(X)
        labels = km.labels_
        sil = None
        k = int(len(set(labels)))
    else:
        sil, k, labels = best

    return {
        "labels": {uid: int(lab) for uid, lab in zip(ids, labels)},
        "k": int(k),
        "silhouette": round(float(sil), 4) if sil is not None else None,
        "vocab": vocab,
    }
