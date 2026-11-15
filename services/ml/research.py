"""Marriage Attitudes Lab (CLAUDE §7).

- Survey definition (~20 Likert items tagged by hesitancy dimension)
- Synthetic survey generator (for the demo + notebook)
- KMeans persona clustering (k via silhouette) → labelled personas
- Topic modelling (BERTopic if installed, else sklearn LDA fallback)

Each persona maps to the Jodify features that address it (CLAUDE §7.5).
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

# --- Survey (dimension-tagged Likert items, 1=disagree .. 5=agree) ----------
QUESTIONS: List[Dict[str, str]] = [
    {"id": "fin1", "dim": "finance", "text": "I don't feel financially ready for marriage."},
    {"id": "fin2", "dim": "finance", "text": "Wedding and dowry costs worry me."},
    {"id": "fam1", "dim": "family_pressure", "text": "My family pressures me about marriage."},
    {"id": "fam2", "dim": "family_pressure", "text": "It's hard to go against my family's wishes."},
    {"id": "gen1", "dim": "gender_roles", "text": "I worry marriage means unequal gender roles."},
    {"id": "gen2", "dim": "gender_roles", "text": "I fear losing independence in household duties."},
    {"id": "fear1", "dim": "fear_divorce", "text": "Fear of choosing the wrong partner holds me back."},
    {"id": "fear2", "dim": "fear_divorce", "text": "Seeing marriages fail makes me cautious."},
    {"id": "car1", "dim": "career", "text": "I want to focus on my career first."},
    {"id": "car2", "dim": "career", "text": "Marriage could slow my career down."},
    {"id": "ind1", "dim": "independence", "text": "I value my independence too much right now."},
    {"id": "ind2", "dim": "independence", "text": "I like my life the way it is."},
    {"id": "kid1", "dim": "childfree", "text": "Pressure to have children puts me off marriage."},
    {"id": "kid2", "dim": "childfree", "text": "I'm unsure about, or don't want, children."},
    {"id": "mh1", "dim": "mental_health", "text": "Marriage feels overwhelming for my mental health."},
    {"id": "mh2", "dim": "mental_health", "text": "I feel anxious about such a big commitment."},
    {"id": "app1", "dim": "app_fatigue", "text": "Dating/matrimony apps exhaust me."},
    {"id": "app2", "dim": "app_fatigue", "text": "Endless swiping has burned me out."},
    {"id": "saf1", "dim": "safety", "text": "Safety concerns make dating hard for me."},
    {"id": "exc1", "dim": "exclusion", "text": "Matrimony options don't include people like me."},
]

DIMENSIONS = sorted({q["dim"] for q in QUESTIONS})

# Persona signatures: the dimensions that define each persona + the Jodify
# features that address it (CLAUDE §7.5).
PERSONAS: List[Dict] = [
    {"key": "financially_not_ready", "label": "Financially not ready",
     "dims": ["finance"], "features": ["F4", "F5"]},
    {"key": "family_pressured", "label": "Family-pressured",
     "dims": ["family_pressure"], "features": ["F7", "F8"]},
    {"key": "career_first", "label": "Career-first",
     "dims": ["career"], "features": ["F5", "F9"]},
    {"key": "freedom_seeker", "label": "Freedom-seeker",
     "dims": ["independence", "gender_roles"], "features": ["F2", "F15"]},
    {"key": "childfree", "label": "Childfree",
     "dims": ["childfree"], "features": ["F6"]},
    {"key": "excluded_lgbtq", "label": "Excluded (LGBTQ+)",
     "dims": ["exclusion"], "features": ["F15"]},
    {"key": "ready_but_burnt_out", "label": "Ready-but-burnt-out",
     "dims": ["app_fatigue", "mental_health"], "features": ["F9", "F10"]},
]

AGE_GROUPS = ["18-24", "25-29", "30-34", "35+"]
GENDERS = ["woman", "man", "non_binary", "prefer_not"]
CITY_TIERS = ["metro", "tier_1", "tier_2", "tier_3"]


# --- Synthetic survey generation -------------------------------------------
def generate_survey(n: int = 400, seed: int = 42) -> List[dict]:
    import numpy as np

    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        persona = PERSONAS[int(rng.integers(0, len(PERSONAS)))]
        answers = {}
        for q in QUESTIONS:
            if q["dim"] in persona["dims"]:
                val = int(np.clip(rng.normal(4.3, 0.6), 1, 5))
            else:
                val = int(np.clip(rng.normal(2.4, 1.0), 1, 5))
            answers[q["id"]] = val
        out.append({
            "answers": answers,
            "age_group": str(rng.choice(AGE_GROUPS, p=[0.35, 0.35, 0.2, 0.1])),
            "gender": str(rng.choice(GENDERS, p=[0.46, 0.46, 0.05, 0.03])),
            "city_tier": str(rng.choice(CITY_TIERS, p=[0.4, 0.3, 0.2, 0.1])),
            "hidden_persona": persona["key"],
        })
    return out


# --- Dimension vectors ------------------------------------------------------
def dimension_scores(answers: Dict[str, int]) -> Dict[str, float]:
    by_dim: Dict[str, List[int]] = {}
    for q in QUESTIONS:
        v = answers.get(q["id"])
        if v is not None:
            by_dim.setdefault(q["dim"], []).append(int(v))
    return {d: (sum(by_dim[d]) / len(by_dim[d]) if by_dim.get(d) else 0.0) for d in DIMENSIONS}


def _matrix(responses: List[dict]):
    import numpy as np

    rows = [dimension_scores(r.get("answers") or {}) for r in responses]
    X = np.array([[row[d] for d in DIMENSIONS] for row in rows], dtype=float)
    return X


def _label_persona(centroid: Dict[str, float]) -> Dict:
    best, best_score = PERSONAS[0], -1.0
    for p in PERSONAS:
        score = sum(centroid.get(d, 0.0) for d in p["dims"]) / len(p["dims"])
        if score > best_score:
            best, best_score = p, score
    return best


def cluster_personas(responses: List[dict], k_range: Tuple[int, int] = (3, 8)) -> dict:
    import numpy as np
    from sklearn.cluster import KMeans

    if len(responses) < 6:
        return {"k": 0, "clusters": [], "silhouette": None}

    X = _matrix(responses)
    best = None
    try:
        from sklearn.metrics import silhouette_score

        for k in range(k_range[0], min(k_range[1], len(responses) - 1) + 1):
            km = KMeans(n_clusters=k, n_init=10, random_state=42).fit(X)
            if len(set(km.labels_)) < 2:
                continue
            s = silhouette_score(X, km.labels_)
            if best is None or s > best[0]:
                best = (s, k, km)
    except Exception:
        best = None

    if best is None:
        km = KMeans(n_clusters=min(7, len(responses) - 1), n_init=10, random_state=42).fit(X)
        sil, k = None, int(len(set(km.labels_)))
    else:
        sil, k, km = best

    clusters = []
    for ci in range(km.n_clusters):
        centroid = {d: float(km.cluster_centers_[ci][i]) for i, d in enumerate(DIMENSIONS)}
        persona = _label_persona(centroid)
        size = int((km.labels_ == ci).sum())
        if size == 0:
            continue
        top_dims = sorted(centroid, key=centroid.get, reverse=True)[:3]
        clusters.append({
            "cluster": ci,
            "persona": persona["label"],
            "persona_key": persona["key"],
            "features": persona["features"],
            "size": size,
            "top_dimensions": top_dims,
        })
    clusters.sort(key=lambda c: c["size"], reverse=True)
    return {"k": int(k), "silhouette": round(float(sil), 4) if sil is not None else None, "clusters": clusters}


# --- Topic modelling --------------------------------------------------------
def topics(texts: List[str], n_topics: int = 6, n_words: int = 8) -> dict:
    texts = [t for t in texts if t and t.strip()]
    if len(texts) < 5:
        return {"backend": "none", "topics": []}
    # Prefer BERTopic.
    try:
        from bertopic import BERTopic  # type: ignore

        model = BERTopic(verbose=False)
        topics_, _ = model.fit_transform(texts)
        info = model.get_topic_info()
        out = []
        for t in info["Topic"].tolist():
            if t == -1:
                continue
            words = [w for w, _ in model.get_topic(t)][:n_words]
            out.append({"topic": int(t), "words": words})
        return {"backend": "bertopic", "topics": out[:n_topics]}
    except Exception:
        pass
    # Fallback: CountVectorizer + LDA.
    try:
        from sklearn.decomposition import LatentDirichletAllocation
        from sklearn.feature_extraction.text import CountVectorizer

        vec = CountVectorizer(stop_words="english", max_df=0.9, min_df=2)
        dtm = vec.fit_transform(texts)
        vocab = vec.get_feature_names_out()
        k = min(n_topics, dtm.shape[0], max(2, dtm.shape[1] // 3))
        lda = LatentDirichletAllocation(n_components=k, random_state=42)
        lda.fit(dtm)
        out = []
        for ti, comp in enumerate(lda.components_):
            top = comp.argsort()[::-1][:n_words]
            out.append({"topic": ti, "words": [vocab[i] for i in top]})
        return {"backend": "lda", "topics": out}
    except Exception as e:  # pragma: no cover
        return {"backend": "error", "topics": [], "reason": str(e)}
