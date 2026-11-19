"""Profile text embeddings.

Primary: sentence-transformers (all-MiniLM-L6-v2, 384-dim) — matches the
pgvector(384) column. Loaded lazily on first use.

Fallback: a deterministic hashing bag-of-words embedding (also 384-dim) used
when sentence-transformers / torch aren't installed. This keeps the matching
pipeline runnable offline; within one deployment the choice is consistent, so
cosine comparisons stay meaningful. Swap in the real model for the viva by
installing requirements-embed.txt.
"""

from __future__ import annotations

import hashlib
import math
import re
import threading
from typing import List, Optional, Tuple

DIM = 384
MODEL_NAME = "all-MiniLM-L6-v2"

_model = None          # cached SentenceTransformer, if available
_backend: Optional[str] = None


_lock = threading.Lock()


def _try_load_model():
    """Load once. Locked: the daily-batch thread and request threads can race
    here, and a half-initialised model must never be observed."""
    global _model, _backend
    if _backend is not None:
        return
    with _lock:
        if _backend is not None:
            return
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore

            _model = SentenceTransformer(MODEL_NAME)
            _backend = "sentence-transformers"
        except Exception:
            _model = None
            _backend = "hash-fallback"


def backend() -> str:
    _try_load_model()
    return _backend or "hash-fallback"


_TOKEN = re.compile(r"[a-z0-9]+")


def _hash_embed(text: str) -> List[float]:
    """Deterministic 384-dim hashing embedding, L2-normalised."""
    vec = [0.0] * DIM
    for tok in _TOKEN.findall((text or "").lower()):
        h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
        idx = h % DIM
        sign = 1.0 if (h >> 8) % 2 == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [v / norm for v in vec]
    return vec


def embed_texts(texts: List[str]) -> Tuple[List[List[float]], str]:
    """Return (vectors, model_name)."""
    _try_load_model()
    if _model is not None:
        vecs = _model.encode(texts, normalize_embeddings=True)
        return [list(map(float, v)) for v in vecs], MODEL_NAME
    return [_hash_embed(t) for t in texts], "hash-fallback"


def profile_text(p: dict) -> str:
    """Build the text we embed for a profile: bio + interests + values."""
    parts: List[str] = []
    if p.get("bio"):
        parts.append(str(p["bio"]))
    if p.get("interests"):
        parts.append("Interests: " + ", ".join(p["interests"]))
    if p.get("values"):
        parts.append("Values: " + ", ".join(p["values"]))
    return " ".join(parts).strip()
