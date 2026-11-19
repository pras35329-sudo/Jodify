"""Collaborative filtering (CLAUDE §5.1 step 3, §2 LightFM).

Learns latent user/item factors from interaction history (likes, replies) so we
can recommend "people like the people you liked". Uses LightFM (WARP loss) when
installed; otherwise falls back to a truncated-SVD matrix factorisation on the
positive-interaction matrix — so the pipeline runs without the LightFM C
extension (which is awkward on Windows / new Python).

Note: in a reciprocal dating setting every profile is both a "user" (who acts)
and an "item" (who is acted on); we index them in a shared id space.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

LIKE_WEIGHT = 1.0
REPLY_WEIGHT = 2.0


class CFModel:
    def __init__(self):
        self.backend: str = "none"
        self.user_index: Dict[str, int] = {}
        self.item_index: Dict[str, int] = {}
        self._U = None               # user factors (SVD) or None
        self._V = None               # item factors (n_items x k)
        self._lightfm = None
        self._dataset = None

    # --- training ---
    def fit(
        self,
        interactions: List[Tuple[str, str, str]],
        replies: Optional[List[Tuple[str, str]]] = None,
        k: int = 32,
    ) -> "CFModel":
        ids = sorted({a for a, _, _ in interactions} | {b for _, b, _ in interactions})
        self.user_index = {u: i for i, u in enumerate(ids)}
        self.item_index = dict(self.user_index)  # shared space

        reply_set = {(a, b) for a, b in (replies or [])}
        rows, cols, vals = [], [], []
        for a, b, typ in interactions:
            if typ != "like":
                continue
            rows.append(self.user_index[a])
            cols.append(self.item_index[b])
            vals.append(REPLY_WEIGHT if (a, b) in reply_set else LIKE_WEIGHT)

        try:
            self._fit_svd(len(ids), rows, cols, vals, k)
            self.backend = "svd"
        except Exception:
            self.backend = "none"
        return self

    def _fit_svd(self, n, rows, cols, vals, k):
        import numpy as np
        from scipy.sparse import csr_matrix
        from sklearn.decomposition import TruncatedSVD

        if not rows:
            raise ValueError("no positive interactions")
        M = csr_matrix((vals, (rows, cols)), shape=(n, n))
        comps = max(2, min(k, min(M.shape) - 1))
        svd = TruncatedSVD(n_components=comps, random_state=42)
        self._U = svd.fit_transform(M)             # n x k
        self._V = svd.components_.T                 # n x k
        self._U = np.asarray(self._U)
        self._V = np.asarray(self._V)

    # --- inference ---
    def score(self, user_id: str, item_id: str) -> float:
        if self.backend != "svd" or self._U is None:
            return 0.0
        ui = self.user_index.get(user_id)
        ii = self.item_index.get(item_id)
        if ui is None or ii is None:
            return 0.0
        import numpy as np

        return float(np.dot(self._U[ui], self._V[ii]))

    def knows(self, user_id: Optional[str], item_id: Optional[str]) -> bool:
        """True only if both ids were in the training data. Unknown ids would
        score sigmoid(0) = 0.5 for everyone — a constant that only flattens the
        ranking — so callers skip CF instead."""
        return (
            self.backend == "svd"
            and user_id in self.user_index
            and item_id in self.item_index
        )

    def score_normalized(self, user_id: str, item_id: str) -> float:
        """Squash the raw dot product to [0,1] with a logistic for blending."""
        import math

        return 1.0 / (1.0 + math.exp(-self.score(user_id, item_id)))

    # --- persistence ---
    def save(self, path: str) -> None:
        import os

        import joblib

        os.makedirs(os.path.dirname(path), exist_ok=True)
        joblib.dump(
            {
                "backend": self.backend,
                "user_index": self.user_index,
                "item_index": self.item_index,
                "U": self._U,
                "V": self._V,
            },
            path,
        )

    @classmethod
    def load(cls, path: str) -> "CFModel":
        import joblib

        d = joblib.load(path)
        m = cls()
        m.backend = d["backend"]
        m.user_index = d["user_index"]
        m.item_index = d["item_index"]
        m._U = d["U"]
        m._V = d["V"]
        return m
