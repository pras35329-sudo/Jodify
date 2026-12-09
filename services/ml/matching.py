"""Daily matching pipeline — v3 (Phase 14).

Per-user request (`daily_matches`):
    today's batch exists → serve it, minus people already liked/passed
    no batch yet         → hard filters (SQL) → hybrid score → fairness
                           re-rank (exposure + MMR) → persist top-5

Whole-population batch (`run_daily_batch`, once a day):
    hard filters for everyone → P(u likes v) both directions → δ = P·P →
    exposure-constrained deferred acceptance (ecda.py) → persist ≤5 each

Signals per pair (hybrid relevance):
    compatibility (scoring.py) · reciprocal model · collaborative filtering
    + OBSERVED reciprocity: if v already liked u, P(v likes u) = 1
    + private responsiveness (F10): slow repliers rank slightly lower

Everything here is IO (Supabase). Pure logic lives in scoring.py / ecda.py /
fairness.py and is unit tested separately.
"""

from __future__ import annotations

import json
import os
import time
from datetime import date
from typing import Dict, Iterable, List, Optional, Set, Tuple

import ecda
import embeddings as emb
import fairness
import scoring
from cf import CFModel
from db import service_client
from reciprocal import ReciprocalModel, harmonic_mean

DAILY_LIMIT = 5
CANDIDATE_FANOUT = 40
RECEIVER_BUDGET = 2.5          # expected likes per person per day (ECDA)

MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
# Hybrid blend (CLAUDE §5.1). Only available signals are used (renormalised).
HYBRID_WEIGHTS = {"compat": 0.50, "reciprocal": 0.35, "cf": 0.15}

_models = {"loaded": False, "reciprocal": None, "cf": None}
_idf_state = {"at": 0.0}
IDF_TTL_SECONDS = 3600


# --- model / population state ------------------------------------------------
def _load_models() -> dict:
    """Lazy-load trained models from models/ if present."""
    if _models["loaded"]:
        return _models
    try:
        rp = os.path.join(MODELS_DIR, "reciprocal.joblib")
        if os.path.exists(rp):
            _models["reciprocal"] = ReciprocalModel.load(rp)
    except Exception:
        _models["reciprocal"] = None
    try:
        # Prefer the model trained on LIVE interactions (keyed by real user ids);
        # the seed-trained one only knows synthetic seed ids.
        for name in ("cf_live.joblib", "cf.joblib"):
            cp = os.path.join(MODELS_DIR, name)
            if os.path.exists(cp):
                _models["cf"] = CFModel.load(cp)
                break
    except Exception:
        _models["cf"] = None
    _models["loaded"] = True
    return _models


def train_cf_from_db(min_likes: int = 50) -> dict:
    """Retrain collaborative filtering on the live interaction log."""
    sb = service_client()
    rows: List[dict] = []
    start = 0
    while True:
        page = sb.table("interactions").select("actor_id, target_id, type").range(start, start + 999).execute().data or []
        rows += page
        if len(page) < 1000:
            break
        start += 1000
    likes = sum(1 for r in rows if r["type"] == "like")
    if likes < min_likes:
        return {"trained": False, "likes": likes, "reason": f"need ≥{min_likes} likes"}
    model = CFModel().fit([(r["actor_id"], r["target_id"], r["type"]) for r in rows])
    if model.backend != "svd":
        return {"trained": False, "likes": likes}
    model.save(os.path.join(MODELS_DIR, "cf_live.joblib"))
    _models["cf"] = model
    return {"trained": True, "likes": likes, "users": len(model.user_index)}


def refresh_interest_idf(sb, force: bool = False) -> None:
    """Interest document frequencies over all completed profiles (cached 1h)."""
    if not force and time.time() - _idf_state["at"] < IDF_TTL_SECONDS:
        return
    rows = sb.table("profiles").select("interests").eq("onboarding_completed", True).execute().data or []
    df: Dict[str, int] = {}
    for r in rows:
        for t in set(r.get("interests") or []):
            df[t] = df.get(t, 0) + 1
    scoring.set_interest_idf(df, max(1, len(rows)))
    _idf_state["at"] = time.time()


# --- profile loading -----------------------------------------------------------
def _age(dob: Optional[str]) -> Optional[int]:
    if not dob:
        return None
    try:
        y, m, d = (int(x) for x in str(dob)[:10].split("-"))
    except ValueError:
        return None
    today = date.today()
    return today.year - y - ((today.month, today.day) < (m, d))


def _parse_vector(v) -> Optional[List[float]]:
    if v is None:
        return None
    if isinstance(v, list):
        return [float(x) for x in v]
    if isinstance(v, str):
        try:
            return [float(x) for x in json.loads(v)]
        except Exception:
            return None
    return None


def _normalize(profile: dict, qa: Dict[str, dict], bp: Optional[dict], emb_vec) -> dict:
    personality = qa.get("personality_values", {}) or {}
    return {
        "id": profile["id"],
        "age": _age(profile.get("date_of_birth")),
        "city": profile.get("city"),
        "bio": profile.get("bio"),
        "display_name": profile.get("display_name"),
        "profession": profile.get("profession"),
        "interests": profile.get("interests") or [],
        "relationship_intent": profile.get("relationship_intent"),
        "marriage_timeline": profile.get("marriage_timeline"),
        "kids": profile.get("kids"),
        "is_demo": bool(profile.get("is_demo")),
        "values": personality.get("values") or [],
        "big5": personality.get("big5") or {},
        "financial": qa.get("financial", {}) or {},
        "conflict": qa.get("conflict", {}) or {},
        "blueprint": {k: v for k, v in (bp or {}).items()
                      if k in scoring.BLUEPRINT_FIELDS and v is not None},
        "bio_embedding": _parse_vector(emb_vec),
    }


def _chunks(xs: List[str], n: int = 200) -> Iterable[List[str]]:
    for i in range(0, len(xs), n):
        yield xs[i : i + n]


def load_profiles(sb, ids: List[str]) -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    for part in _chunks(list(dict.fromkeys(ids))):
        profiles = sb.table("profiles").select(
            "id, display_name, bio, interests, city, profession, relationship_intent,"
            " marriage_timeline, date_of_birth, kids, is_demo"
        ).in_("id", part).execute().data or []
        qa_rows = sb.table("questionnaire_answers").select("user_id, section, answers").in_("user_id", part).execute().data or []
        bp_rows = sb.table("blueprint").select("*").in_("user_id", part).execute().data or []
        emb_rows = sb.table("embeddings").select("user_id, profile_embedding").in_("user_id", part).execute().data or []
        qa_by: Dict[str, Dict[str, dict]] = {}
        for r in qa_rows:
            qa_by.setdefault(r["user_id"], {})[r["section"]] = r.get("answers") or {}
        bp_by = {r["user_id"]: r for r in bp_rows}
        emb_by = {r["user_id"]: r.get("profile_embedding") for r in emb_rows}
        for p in profiles:
            out[p["id"]] = _normalize(p, qa_by.get(p["id"], {}), bp_by.get(p["id"]), emb_by.get(p["id"]))
    return out


# --- live signals ------------------------------------------------------------
def _likes_toward(sb, target: str) -> Set[str]:
    rows = sb.table("interactions").select("actor_id").eq("target_id", target).eq("type", "like").execute().data or []
    return {r["actor_id"] for r in rows}


def _acted_by(sb, actor: str, ids: List[str]) -> Set[str]:
    if not ids:
        return set()
    rows = sb.table("interactions").select("target_id").eq("actor_id", actor).in_("target_id", ids).execute().data or []
    return {r["target_id"] for r in rows}


def _like_counts(sb, ids: List[str]) -> Dict[str, int]:
    d: Dict[str, int] = {}
    for part in _chunks(ids):
        rows = sb.table("interactions").select("target_id").eq("type", "like").in_("target_id", part).execute().data or []
        for r in rows:
            d[r["target_id"]] = d.get(r["target_id"], 0) + 1
    return d


def _exposure_counts(sb, ids: List[str]) -> Dict[str, int]:
    d: Dict[str, int] = {}
    for part in _chunks(ids):
        rows = sb.table("daily_suggestions").select("candidate_id").in_("candidate_id", part).execute().data or []
        for r in rows:
            d[r["candidate_id"]] = d.get(r["candidate_id"], 0) + 1
    return d


def _responsiveness(sb, ids: List[str]) -> Dict[str, float]:
    d: Dict[str, float] = {}
    for part in _chunks(ids):
        rows = sb.table("user_metrics").select("user_id, responsiveness_score, samples").in_("user_id", part).execute().data or []
        for r in rows:
            if (r.get("samples") or 0) >= 3:  # need a few replies before trusting it
                d[r["user_id"]] = float(r["responsiveness_score"])
    return d


# --- scoring -----------------------------------------------------------------
def p_like(me: dict, other: dict, models: dict, pop_other: float, liked: bool) -> float:
    """P(me likes other). Observed likes trump predictions."""
    if liked:
        return 1.0
    rm = models.get("reciprocal")
    if rm is not None:
        return rm.p_like(me, other, pop_other)
    return scoring.compatibility(me, other)[0]


def hybrid_score(
    me: dict,
    c: dict,
    models: dict,
    pop_me: float,
    pop_c: float,
    c_liked_me: bool = False,
    responsiveness: Optional[float] = None,
) -> Tuple[float, dict]:
    """Blend compatibility + reciprocal + CF into one relevance score."""
    compat, comps = scoring.compatibility(me, c)
    parts = {"compat": compat}
    weights = {"compat": HYBRID_WEIGHTS["compat"]}

    if models.get("reciprocal") is not None or c_liked_me:
        p_me = p_like(me, c, models, pop_c, liked=False)
        p_them = p_like(c, me, models, pop_me, liked=c_liked_me)
        parts["reciprocal"] = harmonic_mean(p_me, p_them)
        weights["reciprocal"] = HYBRID_WEIGHTS["reciprocal"]

    cfm = models.get("cf")
    if cfm is not None and cfm.knows(me.get("id"), c.get("id")):
        parts["cf"] = cfm.score_normalized(me["id"], c["id"])
        weights["cf"] = HYBRID_WEIGHTS["cf"]

    tw = sum(weights.values())
    hybrid = sum(parts[k] * weights[k] for k in parts) / tw if tw else 0.0
    if responsiveness is not None:  # F10: private, small effect (±5%)
        hybrid *= 0.95 + 0.1 * responsiveness
    merged = {**comps, **{k: parts[k] for k in parts if k != "compat"}}
    return min(1.0, hybrid), merged


SHAP_LABELS = {
    "blueprint": "Life Blueprint fit",
    "values": "Shared values",
    "personality": "Temperament",
    "interests": "Shared interests",
    "financial": "Money attitudes",
    "conflict": "How you handle conflict",
    "bio_semantic": "Similar outlook (bios)",
    "life_goals": "Life goals (timeline, kids)",
    "age_gap": "Age difference",
    "same_city": "Same city",
}


def shap_drivers(models: dict, me: dict, c: dict, pop_me: float = 0.0, pop_c: float = 0.0, top: int = 4) -> List[dict]:
    """SHAP explanation of the reciprocal score (F18 / CLAUDE §5.2).

    Averages the exact linear-SHAP values of both directions — why you'd like
    them and why they'd like you — so the card explains the MUTUAL prediction.
    Popularity is excluded from display ("you're popular" isn't a reason).
    """
    rm = models.get("reciprocal")
    if rm is None:
        return []
    ab = rm.shap_values(me, c, pop_c)
    ba = rm.shap_values(c, me, pop_me)
    if not ab or not ba:
        return []
    mutual = {k: (ab["values"][k] + ba["values"][k]) / 2 for k in ab["values"] if k in SHAP_LABELS}
    ranked = sorted(mutual.items(), key=lambda kv: -abs(kv[1]))[:top]
    return [{"feature": k, "label": SHAP_LABELS[k], "shap": round(v, 3)} for k, v in ranked]


def _card(me: dict, c: dict, score: float, comps: dict, liked_you: bool, drivers: Optional[List[dict]] = None) -> dict:
    sentence, factors = scoring.explanation(me, c)
    return {
        "candidate_id": c["id"],
        "score": round(score, 4),
        "components": {k: round(v, 4) for k, v in comps.items()},
        "explanation": sentence,
        "factors": factors,
        "shap": drivers or [],
        "worth_discussing": scoring.worth_discussing(me, c),
        "liked_you": liked_you,
        "blueprint_comparison": scoring.blueprint_comparison(me, c),
    }


def _jaccard(a, b) -> float:
    sa, sb_ = set(a or []), set(b or [])
    u = sa | sb_
    return len(sa & sb_) / len(u) if u else 0.0


# --- per-user request ------------------------------------------------------------
def daily_matches(user_id: str, limit: int = DAILY_LIMIT) -> List[dict]:
    sb = service_client()
    today = date.today().isoformat()
    models = _load_models()
    refresh_interest_idf(sb)

    existing = sb.table("daily_suggestions").select("candidate_id, rank").eq(
        "user_id", user_id
    ).eq("suggested_on", today).order("rank").execute().data or []

    if existing:
        cand_ids = [r["candidate_id"] for r in existing]
        # Bug fix: people you already liked/passed today must not come back.
        acted = _acted_by(sb, user_id, cand_ids)
        cand_ids = [c for c in cand_ids if c not in acted]
        if not cand_ids:
            return []
    else:
        rpc = sb.rpc("match_candidates", {"p_user": user_id, "p_limit": CANDIDATE_FANOUT}).execute()
        cand_ids = [r["candidate_id"] for r in (rpc.data or [])]

    profiles = load_profiles(sb, [user_id] + cand_ids)
    me = profiles.get(user_id)
    if not me or not cand_ids:
        return []

    liked_me = _likes_toward(sb, user_id)
    pop = _like_counts(sb, cand_ids + [user_id])
    max_pop = max(pop.values()) if pop else 1
    resp = _responsiveness(sb, cand_ids)

    relevance: Dict[str, float] = {}
    comp_by: Dict[str, dict] = {}
    for cid in cand_ids:
        c = profiles.get(cid)
        if not c:
            continue
        hyb, comps = hybrid_score(
            me, c, models,
            pop.get(user_id, 0) / max_pop, pop.get(cid, 0) / max_pop,
            c_liked_me=cid in liked_me, responsiveness=resp.get(cid),
        )
        relevance[cid] = hyb
        comp_by[cid] = comps

    def sim(x: str, y: str) -> float:
        px, py = profiles.get(x), profiles.get(y)
        if not px or not py:
            return 0.0
        cb = scoring.cosine(px.get("bio_embedding"), py.get("bio_embedding"))
        return cb if cb is not None else _jaccard(px.get("interests"), py.get("interests"))

    scorable = [c for c in cand_ids if c in relevance]
    if existing:
        ordered = sorted(scorable, key=lambda c: relevance[c], reverse=True)
    else:
        ordered = fairness.fair_rerank(
            scorable, relevance, sim, exposure=_exposure_counts(sb, scorable), lambda_=0.75, k=limit,
        )
        top = ordered[:limit]
        if top:
            sb.table("daily_suggestions").upsert(
                [
                    {"user_id": user_id, "candidate_id": cid, "suggested_on": today, "rank": i,
                     "score": round(relevance[cid], 4)}
                    for i, cid in enumerate(top)
                ],
                on_conflict="user_id,candidate_id,suggested_on",
            ).execute()

    pm = pop.get(user_id, 0) / max_pop
    return [_card(me, profiles[cid], relevance[cid], comp_by.get(cid, {}), cid in liked_me,
                  shap_drivers(models, me, profiles[cid], pm, pop.get(cid, 0) / max_pop))
            for cid in ordered[:limit]]


def pair_cards(user_id: str, candidate_ids: List[str]) -> List[dict]:
    """Explainable cards for specific people (e.g. everyone who liked you), so
    you can see WHY you'd match before accepting or declining."""
    if not candidate_ids:
        return []
    sb = service_client()
    models = _load_models()
    refresh_interest_idf(sb)
    profiles = load_profiles(sb, [user_id] + candidate_ids)
    me = profiles.get(user_id)
    if not me:
        return []
    liked_me = _likes_toward(sb, user_id)
    pop = _like_counts(sb, candidate_ids + [user_id])
    max_pop = max(pop.values()) if pop else 1
    out = []
    for cid in candidate_ids:
        c = profiles.get(cid)
        if not c:
            continue
        hyb, comps = hybrid_score(
            me, c, models, pop.get(user_id, 0) / max_pop, pop.get(cid, 0) / max_pop,
            c_liked_me=cid in liked_me,
        )
        out.append(_card(me, c, hyb, comps, cid in liked_me,
                         shap_drivers(models, me, c, pop.get(user_id, 0) / max_pop, pop.get(cid, 0) / max_pop)))
    return out


def study_candidates(user_id: str, per_arm: int = 3, seed: Optional[int] = None) -> List[dict]:
    """Blind evaluation set: our ranker's top-k vs k random eligible people.

    Both arms come from the SAME hard-filtered pool (so 'random' is a fair
    baseline, not obviously-wrong people), then the six are shuffled. The arm
    is stored server-side and never shown to the participant.
    """
    import random

    sb = service_client()
    models = _load_models()
    refresh_interest_idf(sb)
    rpc = sb.rpc("match_candidates", {"p_user": user_id, "p_limit": CANDIDATE_FANOUT}).execute()
    pool = [r["candidate_id"] for r in (rpc.data or [])]
    if len(pool) < per_arm * 2:
        return []
    profiles = load_profiles(sb, [user_id] + pool)
    me = profiles.get(user_id)
    if not me:
        return []
    rel = {}
    for cid in pool:
        if cid in profiles:
            rel[cid], _ = hybrid_score(me, profiles[cid], models, 0.0, 0.0)
    ranked = sorted(rel, key=lambda c: -rel[c])
    model_arm = ranked[:per_arm]
    rng = random.Random(seed if seed is not None else hash(user_id) & 0xFFFF)
    random_arm = rng.sample(ranked[per_arm:], per_arm)
    items = [{"candidate_id": c, "arm": "model"} for c in model_arm] + [{"candidate_id": c, "arm": "random"} for c in random_arm]
    rng.shuffle(items)
    return items


# --- whole-population daily batch (ECDA) ---------------------------------------
def run_daily_batch(limit: int = DAILY_LIMIT, budget: float = RECEIVER_BUDGET, dry_run: bool = False) -> dict:
    """Build tomorrow's / today's batch for every active user with ECDA.

    Users who already have a batch for today are skipped (they've been served).
    Returns ECDA metrics next to the one-sided top-k baseline on the same pairs.
    """
    t0 = time.time()
    sb = service_client()
    today = date.today().isoformat()
    cf_status = train_cf_from_db() if not dry_run else {"trained": False}
    models = _load_models()
    refresh_interest_idf(sb, force=True)

    users = [r["id"] for r in (sb.table("profiles").select("id").eq("onboarding_completed", True)
                               .eq("is_discoverable", True).execute().data or [])]
    served: Set[str] = set()
    for part in _chunks(users):
        rows = sb.table("daily_suggestions").select("user_id").eq("suggested_on", today).in_("user_id", part).execute().data or []
        served |= {r["user_id"] for r in rows}
    viewers = [u for u in users if u not in served]

    cand: Dict[str, List[str]] = {}
    for u in viewers:
        rpc = sb.rpc("match_candidates", {"p_user": u, "p_limit": CANDIDATE_FANOUT}).execute()
        cand[u] = [r["candidate_id"] for r in (rpc.data or [])]

    everyone = list({*viewers, *(c for cs in cand.values() for c in cs)})
    profiles = load_profiles(sb, everyone)
    pop = _like_counts(sb, everyone)
    max_pop = max(pop.values()) if pop else 1
    likes: Set[Tuple[str, str]] = set()
    for part in _chunks(everyone):
        rows = sb.table("interactions").select("actor_id, target_id").eq("type", "like").in_("target_id", part).execute().data or []
        likes |= {(r["actor_id"], r["target_id"]) for r in rows}

    # Directed pairs u→v with both-direction like probabilities in one batch call.
    directed = [(u, v) for u, vs in cand.items() for v in vs if u in profiles and v in profiles]
    rm = models.get("reciprocal")
    triples_uv = [(profiles[u], profiles[v], pop.get(v, 0) / max_pop) for u, v in directed]
    triples_vu = [(profiles[v], profiles[u], pop.get(u, 0) / max_pop) for u, v in directed]
    if rm is not None:
        p_uv, p_vu = rm.p_like_batch(triples_uv), rm.p_like_batch(triples_vu)
    else:
        p_uv = [scoring.compatibility(a, b)[0] for a, b, _ in triples_uv]
        p_vu = [scoring.compatibility(a, b)[0] for a, b, _ in triples_vu]

    pairs: List[ecda.Pair] = []
    for (u, v), puv, pvu in zip(directed, p_uv, p_vu):
        if (v, u) in likes:
            pvu = 1.0  # observed reciprocity
        pairs.append((u, v, puv * pvu, puv))

    batch = ecda.ecda_assign(pairs, capacity=limit, budget=budget)
    metrics = {
        "ecda": ecda.batch_metrics(batch, pairs),
        "one_sided_baseline": ecda.batch_metrics(ecda.one_sided_topk(pairs, capacity=limit), pairs),
    }

    written = 0
    if not dry_run:
        delta = {(u, v): d for u, v, d, _ in pairs}
        rows = []
        for u, vs in batch.items():
            for i, v in enumerate(vs):
                rows.append({"user_id": u, "candidate_id": v, "suggested_on": today, "rank": i,
                             "score": round(delta.get((u, v), 0.0), 4)})
        for i in range(0, len(rows), 500):
            sb.table("daily_suggestions").upsert(rows[i : i + 500], on_conflict="user_id,candidate_id,suggested_on").execute()
        written = len(rows)

    return {
        "date": today,
        "viewers": len(viewers),
        "skipped_already_served": len(served),
        "pairs_scored": len(pairs),
        "suggestions_written": written,
        "receiver_budget": budget,
        "cf": cf_status,
        "metrics": metrics,
        "seconds": round(time.time() - t0, 1),
    }


# --- embeddings ----------------------------------------------------------------
def _embed_rows(sb, profiles: List[dict]) -> List[dict]:
    ids = [p["id"] for p in profiles]
    values_by: Dict[str, List[str]] = {}
    for part in _chunks(ids):
        qa = sb.table("questionnaire_answers").select("user_id, answers").eq("section", "personality_values").in_("user_id", part).execute().data or []
        values_by.update({r["user_id"]: (r.get("answers") or {}).get("values") or [] for r in qa})
    texts = [emb.profile_text({**p, "values": values_by.get(p["id"], [])}) for p in profiles]
    vectors, model = emb.embed_texts(texts)
    return [{"user_id": p["id"], "profile_embedding": vectors[i], "model": model} for i, p in enumerate(profiles)]


def embed_user(user_id: str) -> dict:
    """(Re)compute one user's embedding — called on onboarding finish / profile save."""
    sb = service_client()
    rows = sb.table("profiles").select("id, bio, interests").eq("id", user_id).execute().data or []
    if not rows:
        return {"embedded": 0}
    out = _embed_rows(sb, rows)
    sb.table("embeddings").upsert(out, on_conflict="user_id").execute()
    return {"embedded": 1, "backend": emb.backend(), "model": out[0]["model"]}


def backfill_embeddings(limit: int = 5000, force: bool = False) -> dict:
    """Embed completed profiles that lack an embedding — or all of them when
    `force` (e.g. after switching from the hashing fallback to the real model)."""
    sb = service_client()
    have = sb.table("embeddings").select("user_id, model").execute().data or []
    current = emb.MODEL_NAME if emb.backend() == "sentence-transformers" else "hash-fallback"
    done = {r["user_id"] for r in have if not force and r.get("model") == current}
    profiles = sb.table("profiles").select("id, bio, interests").eq("onboarding_completed", True).limit(limit).execute().data or []
    pending = [p for p in profiles if p["id"] not in done]
    if not pending:
        return {"embedded": 0, "backend": emb.backend()}
    rows = _embed_rows(sb, pending)
    for i in range(0, len(rows), 100):
        sb.table("embeddings").upsert(rows[i : i + 100], on_conflict="user_id").execute()
    return {"embedded": len(rows), "backend": emb.backend(), "model": rows[0]["model"]}
