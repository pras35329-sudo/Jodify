"""Daily matching pipeline (Phase 5, v1).

Orchestrates: hard filters + candidate generation (SQL RPC) → structured
compatibility scoring (scoring.py) → persist the daily top-5 (daily_suggestions)
→ return explainable cards. Reciprocal model, LightFM, fairness re-ranking, and
Gale–Shapley arrive in Phase 6.

Everything here is IO (Supabase). Pure scoring lives in scoring.py and is unit
tested separately.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Dict, List, Optional

import embeddings as emb
import scoring
from db import service_client

DAILY_LIMIT = 5
CANDIDATE_FANOUT = 40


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
        "interests": profile.get("interests") or [],
        "relationship_intent": profile.get("relationship_intent"),
        "marriage_timeline": profile.get("marriage_timeline"),
        "kids": profile.get("kids"),
        "values": personality.get("values") or [],
        "big5": personality.get("big5") or {},
        "financial": qa.get("financial", {}) or {},
        "conflict": qa.get("conflict", {}) or {},
        "blueprint": {k: v for k, v in (bp or {}).items()
                      if k in scoring.BLUEPRINT_FIELDS and v is not None},
        "bio_embedding": _parse_vector(emb_vec),
    }


def _load_profiles(sb, ids: List[str]) -> Dict[str, dict]:
    if not ids:
        return {}
    profiles = sb.table("profiles").select(
        "id, bio, interests, city, relationship_intent, marriage_timeline,"
        " date_of_birth, kids"
    ).in_("id", ids).execute().data or []
    qa_rows = sb.table("questionnaire_answers").select(
        "user_id, section, answers"
    ).in_("user_id", ids).execute().data or []
    bp_rows = sb.table("blueprint").select("*").in_("user_id", ids).execute().data or []
    emb_rows = sb.table("embeddings").select(
        "user_id, profile_embedding"
    ).in_("user_id", ids).execute().data or []

    qa_by: Dict[str, Dict[str, dict]] = {}
    for r in qa_rows:
        qa_by.setdefault(r["user_id"], {})[r["section"]] = r.get("answers") or {}
    bp_by = {r["user_id"]: r for r in bp_rows}
    emb_by = {r["user_id"]: r.get("profile_embedding") for r in emb_rows}

    out: Dict[str, dict] = {}
    for p in profiles:
        out[p["id"]] = _normalize(p, qa_by.get(p["id"], {}), bp_by.get(p["id"]), emb_by.get(p["id"]))
    return out


def _card(me: dict, c: dict, score: float, comps: dict) -> dict:
    sentence, factors = scoring.explanation(me, c)
    return {
        "candidate_id": c["id"],
        "score": round(score, 4),
        "components": {k: round(v, 4) for k, v in comps.items()},
        "explanation": sentence,
        "factors": factors,
        "blueprint_comparison": scoring.blueprint_comparison(me, c),
    }


def daily_matches(user_id: str, limit: int = DAILY_LIMIT) -> List[dict]:
    sb = service_client()
    today = date.today().isoformat()

    # Reuse today's set if it already exists (stable daily batch).
    existing = sb.table("daily_suggestions").select(
        "candidate_id, rank"
    ).eq("user_id", user_id).eq("suggested_on", today).order("rank").execute().data or []

    if existing:
        cand_ids = [r["candidate_id"] for r in existing]
    else:
        rpc = sb.rpc(
            "match_candidates", {"p_user": user_id, "p_limit": CANDIDATE_FANOUT}
        ).execute()
        cand_ids = [r["candidate_id"] for r in (rpc.data or [])]

    profiles = _load_profiles(sb, [user_id] + cand_ids)
    me = profiles.get(user_id)
    if not me:
        return []

    scored = []
    for cid in cand_ids:
        c = profiles.get(cid)
        if not c:
            continue
        s, comps = scoring.compatibility(me, c)
        scored.append((cid, s, comps))
    scored.sort(key=lambda t: t[1], reverse=True)
    top = scored[:limit]

    if not existing and top:
        rows = [
            {
                "user_id": user_id,
                "candidate_id": cid,
                "suggested_on": today,
                "rank": i,
                "score": round(s, 4),
            }
            for i, (cid, s, _) in enumerate(top)
        ]
        sb.table("daily_suggestions").upsert(
            rows, on_conflict="user_id,candidate_id,suggested_on"
        ).execute()

    return [_card(me, profiles[cid], s, comps) for cid, s, comps in top]


def backfill_embeddings(limit: int = 500) -> dict:
    """Embed profiles that have completed onboarding but have no embedding."""
    sb = service_client()
    done = {r["user_id"] for r in (
        sb.table("embeddings").select("user_id").execute().data or []
    )}
    profiles = sb.table("profiles").select(
        "id, bio, interests"
    ).eq("onboarding_completed", True).limit(limit).execute().data or []

    # Pull values to enrich the embedding text.
    ids = [p["id"] for p in profiles if p["id"] not in done]
    if not ids:
        return {"embedded": 0, "backend": emb.backend()}
    qa_rows = sb.table("questionnaire_answers").select(
        "user_id, section, answers"
    ).eq("section", "personality_values").in_("user_id", ids).execute().data or []
    values_by = {r["user_id"]: (r.get("answers") or {}).get("values") or [] for r in qa_rows}

    pending = [p for p in profiles if p["id"] in ids]
    texts = [
        emb.profile_text({**p, "values": values_by.get(p["id"], [])}) for p in pending
    ]
    vectors, model = emb.embed_texts(texts)
    rows = [
        {"user_id": p["id"], "profile_embedding": vectors[i], "model": model}
        for i, p in enumerate(pending)
    ]
    for i in range(0, len(rows), 200):
        sb.table("embeddings").upsert(rows[i : i + 200], on_conflict="user_id").execute()
    return {"embedded": len(rows), "backend": emb.backend(), "model": model}
