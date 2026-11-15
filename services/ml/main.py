"""Jodify ML microservice — FastAPI skeleton (Phase 1).

Only health/readiness endpoints exist for now. Matching, embeddings,
moderation, and the rest of the endpoints in CLAUDE.md §5.3 arrive in
later phases. Keep this file thin; real logic lives in submodules.
"""

from __future__ import annotations

import os

from typing import List, Optional

from dotenv import load_dotenv

load_dotenv()  # read services/ml/.env (Supabase + LLM creds)

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import embeddings as emb
import llm
import scoring
from profile_assist import ProfileAssistRequest, ProfileAssistResponse, suggest

APP_NAME = "jodify-ml"
APP_VERSION = "0.1.0"

app = FastAPI(
    title="Jodify ML Service",
    version=APP_VERSION,
    description="Matching, embeddings, moderation and research endpoints for Jodify.",
)

# Allow the Next.js app (and the HF Spaces preview) to call us during dev.
# Tightened to specific origins before any real deploy.
_allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _allowed_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@app.get("/", response_model=HealthResponse, tags=["meta"])
def root() -> HealthResponse:
    """Root ping — handy because HF Spaces hits '/' by default."""
    return HealthResponse(status="ok", service=APP_NAME, version=APP_VERSION)


@app.get("/health", response_model=HealthResponse, tags=["meta"])
def health() -> HealthResponse:
    """Liveness check used by the frontend and uptime monitors."""
    return HealthResponse(status="ok", service=APP_NAME, version=APP_VERSION)


@app.post("/profile/assist", response_model=ProfileAssistResponse, tags=["profile"])
def profile_assist(req: ProfileAssistRequest) -> ProfileAssistResponse:
    """AI profile helper (F17): suggest an improved bio + tips.

    Returns a suggestion the user edits before saving — never auto-posts.
    Falls back to a deterministic template when no LLM provider is configured.
    """
    return suggest(req)


@app.get("/llm/status", tags=["meta"])
def llm_status() -> dict:
    """Report which LLM provider (if any) is configured — handy for the demo."""
    return {"provider": llm.provider_label(), "embedding_backend": emb.backend()}


# ---------------------------------------------------------------------------
# Matching engine v1 (Phase 5)
# ---------------------------------------------------------------------------
class ScoreProfile(BaseModel):
    """A profile shaped for scoring. All fields optional so partial data works."""

    id: Optional[str] = None
    age: Optional[int] = None
    city: Optional[str] = None
    bio: Optional[str] = None
    interests: List[str] = Field(default_factory=list)
    relationship_intent: Optional[str] = None
    marriage_timeline: Optional[str] = None
    kids: Optional[str] = None
    values: List[str] = Field(default_factory=list)
    big5: dict = Field(default_factory=dict)
    financial: dict = Field(default_factory=dict)
    conflict: dict = Field(default_factory=dict)
    blueprint: dict = Field(default_factory=dict)
    bio_embedding: Optional[List[float]] = None


class PairRequest(BaseModel):
    a: ScoreProfile
    b: ScoreProfile
    phrase_with_llm: bool = False


def _maybe_llm_phrasing(sentence: str, factors: List[str]) -> str:
    """Optionally reword the deterministic explanation more warmly."""
    try:
        text = llm.generate(
            system=(
                "You turn match factors into one warm, specific sentence for a "
                "matchmaking app. No clichés, no mention of caste/religion/looks. "
                "Return only the sentence."
            ),
            user="Factors: " + "; ".join(factors),
            max_tokens=80,
        )
        return text.strip() or sentence
    except llm.LLMUnavailable:
        return sentence


@app.post("/score", tags=["matching"])
def score(req: PairRequest) -> dict:
    """Score a pair and return the component breakdown, F2 blueprint comparison,
    and an F18 explanation. Stateless — no database needed."""
    a, b = req.a.model_dump(), req.b.model_dump()
    overall, comps = scoring.compatibility(a, b)
    sentence, factors = scoring.explanation(a, b)
    if req.phrase_with_llm:
        sentence = _maybe_llm_phrasing(sentence, factors)
    return {
        "score": round(overall, 4),
        "components": {k: round(v, 4) for k, v in comps.items()},
        "blueprint_comparison": scoring.blueprint_comparison(a, b),
        "explanation": sentence,
        "factors": factors,
    }


@app.post("/explain", tags=["matching"])
def explain(req: PairRequest) -> dict:
    a, b = req.a.model_dump(), req.b.model_dump()
    sentence, factors = scoring.explanation(a, b)
    if req.phrase_with_llm:
        sentence = _maybe_llm_phrasing(sentence, factors)
    return {"explanation": sentence, "factors": factors}


class EmbedRequest(BaseModel):
    texts: List[str]


@app.post("/embed", tags=["matching"])
def embed(req: EmbedRequest) -> dict:
    vectors, model = emb.embed_texts(req.texts)
    return {"embeddings": vectors, "model": model, "dim": emb.DIM}


class DailyMatchesRequest(BaseModel):
    user_id: str
    limit: int = 5


@app.post("/daily-matches", tags=["matching"])
def daily_matches(req: DailyMatchesRequest) -> dict:
    """Run the daily pipeline for a user and return explainable cards.
    Requires Supabase env (service role)."""
    try:
        import matching

        cards = matching.daily_matches(req.user_id, limit=req.limit)
        return {"matches": cards, "count": len(cards)}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class ConversationPromptsRequest(BaseModel):
    stage: str = "light"
    shared_interests: List[str] = Field(default_factory=list)
    name_a: Optional[str] = None
    name_b: Optional[str] = None
    use_llm: bool = True


@app.post("/conversation/prompts", tags=["chat"])
def conversation_prompts(req: ConversationPromptsRequest) -> dict:
    """Guided conversation starters for a stage (F11)."""
    import conversation

    prompts, source = conversation.generate_prompts(
        req.stage, req.shared_interests, req.name_a, req.name_b, use_llm=req.use_llm
    )
    return {"prompts": prompts, "source": source, "stage": req.stage}


# ---------------------------------------------------------------------------
# Signature AI features (Phase 9)
# ---------------------------------------------------------------------------
class SimProfile(BaseModel):
    name: Optional[str] = None
    blueprint: dict = Field(default_factory=dict)
    financial: dict = Field(default_factory=dict)
    conflict: dict = Field(default_factory=dict)


class SimulateRequest(BaseModel):
    a: SimProfile
    b: SimProfile
    use_llm: bool = True


@app.post("/simulate-future", tags=["signature"])
def simulate_future(req: SimulateRequest) -> dict:
    """Future Together Simulator (F1). Grounded friction/strengths + 3 questions."""
    import simulator

    return simulator.simulate(req.a.model_dump(), req.b.model_dump(), use_llm=req.use_llm)


class TalkToParentsRequest(BaseModel):
    topic: str = "later_timeline"
    language: str = "en"
    context: str = ""
    use_llm: bool = True


@app.post("/talk-to-parents", tags=["signature"])
def talk_to_parents(req: TalkToParentsRequest) -> dict:
    """Talk-to-parents helper (F8)."""
    import parents

    return parents.generate(req.topic, req.language, req.context, use_llm=req.use_llm)


# ---------------------------------------------------------------------------
# Trust & safety (Phase 8)
# ---------------------------------------------------------------------------
class TextModerationRequest(BaseModel):
    text: str


@app.post("/moderate/text", tags=["safety"])
def moderate_text(req: TextModerationRequest) -> dict:
    """Toxicity + scam + anti-dowry (F3) verdict for a chat message."""
    import moderation

    return moderation.moderate_text(req.text)


class ImageModerationRequest(BaseModel):
    image_base64: str


@app.post("/moderate/image", tags=["safety"])
def moderate_image(req: ImageModerationRequest) -> dict:
    """NSFW check (NudeNet if installed, else available=false)."""
    import imagemod

    return imagemod.check_nsfw(req.image_base64)


class FaceVerifyRequest(BaseModel):
    selfie_base64: str
    profile_base64: str


@app.post("/verify/face", tags=["safety"])
def verify_face(req: FaceVerifyRequest) -> dict:
    """Selfie vs profile photo (DeepFace if installed, else available=false)."""
    import faceverify

    return faceverify.verify(req.selfie_base64, req.profile_base64)


class FraudRequest(BaseModel):
    bio_len: int = 0
    n_interests: int = 0
    age: int = 0
    likes_sent: int = 0
    passes_sent: int = 0
    mutual: int = 0


@app.post("/fraud/score", tags=["safety"])
def fraud_score(req: FraudRequest) -> dict:
    """Fake-profile anomaly score (IsolationForest). Needs a trained model."""
    import os

    import fraud

    path = os.path.join(os.path.dirname(__file__), "models", "fraud.joblib")
    if not os.path.exists(path):
        return {"available": False, "reason": "fraud model not trained"}
    model = fraud.FraudModel.load(path)
    return model.score(fraud.features_from(req.model_dump()))


# ---------------------------------------------------------------------------
# Marriage Attitudes Lab (Phase 12)
# ---------------------------------------------------------------------------
@app.get("/research/questions", tags=["research"])
def research_questions() -> dict:
    """The anonymous survey definition (served to the public survey page)."""
    import research

    return {"questions": research.QUESTIONS, "dimensions": research.DIMENSIONS}


class ClusterRequest(BaseModel):
    responses: Optional[List[dict]] = None  # if omitted, read from DB


@app.post("/research/cluster", tags=["research"])
def research_cluster(req: ClusterRequest) -> dict:
    """KMeans persona clustering over survey responses."""
    import research

    responses = req.responses
    if responses is None:
        try:
            from db import service_client

            sb = service_client()
            responses = (
                sb.table("survey_responses").select("answers, age_group, gender, city_tier").limit(5000).execute().data
                or []
            )
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))
    return research.cluster_personas(responses)


class TopicsRequest(BaseModel):
    texts: List[str]
    n_topics: int = 6


@app.post("/research/topics", tags=["research"])
def research_topics(req: TopicsRequest) -> dict:
    """Topic modelling (BERTopic if installed, else LDA fallback)."""
    import research

    return research.topics(req.texts, n_topics=req.n_topics)


# ---------------------------------------------------------------------------
# Community meetups (Phase 11)
# ---------------------------------------------------------------------------
class EventRecommendRequest(BaseModel):
    user_id: str
    limit: int = 10


@app.post("/events/recommend", tags=["events"])
def events_recommend(req: EventRecommendRequest) -> dict:
    """Recommend meetups via interest clustering + attendees (F14). Needs DB."""
    try:
        import clustering
        import events_reco
        from db import service_client

        sb = service_client()
        me = (
            sb.table("profiles").select("id, city, interests").eq("id", req.user_id).maybeSingle().execute().data
        )
        if not me:
            return {"recommendations": []}

        events = (
            sb.table("events")
            .select("id, title, city, category, starts_at, capacity")
            .eq("status", "published")
            .execute()
            .data
            or []
        )
        if not events:
            return {"recommendations": []}

        eids = [e["id"] for e in events]
        rsvps = (
            sb.table("rsvps").select("event_id, user_id").eq("status", "going").in_("event_id", eids).execute().data
            or []
        )
        attendees_by_event: dict = {}
        for r in rsvps:
            attendees_by_event.setdefault(r["event_id"], []).append(r["user_id"])

        users = (
            sb.table("profiles").select("id, interests").eq("onboarding_completed", True).limit(1000).execute().data
            or []
        )
        interests_by_user = {u["id"]: (u.get("interests") or []) for u in users}
        interests_by_user[me["id"]] = me.get("interests") or []

        clustered = clustering.cluster_users(
            [{"id": u["id"], "interests": u.get("interests") or []} for u in users]
        )
        cluster_by_user = clustered["labels"]

        ranked = events_reco.recommend(
            me.get("interests") or [],
            me.get("city"),
            cluster_by_user.get(me["id"]),
            events,
            attendees_by_event,
            interests_by_user,
            cluster_by_user,
            limit=req.limit,
        )
        by_id = {e["id"]: e for e in events}
        recs = [{**by_id[r["event_id"]], **r} for r in ranked if r["event_id"] in by_id]
        return {"recommendations": recs, "cluster_k": clustered["k"]}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class BackfillRequest(BaseModel):
    limit: int = 500


@app.post("/embed/backfill", tags=["matching"])
def embed_backfill(req: BackfillRequest) -> dict:
    """Embed profiles missing an embedding. Requires Supabase env."""
    try:
        import matching

        return matching.backfill_embeddings(limit=req.limit)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
