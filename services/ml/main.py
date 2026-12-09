"""Jodify ML microservice — FastAPI skeleton (Phase 1).

Only health/readiness endpoints exist for now. Matching, embeddings,
moderation, and the rest of the endpoints in CLAUDE.md §5.3 arrive in
later phases. Keep this file thin; real logic lives in submodules.
"""

from __future__ import annotations

import hmac
import logging
import os
import threading
import time
from datetime import datetime
from typing import Dict, List, Optional

from dotenv import load_dotenv

load_dotenv()  # read services/ml/.env (Supabase + LLM creds)

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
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

# Shared secret between the Next.js server and this service. Endpoints here
# accept user ids and read the database with the service role, so once deployed
# they must only answer our own server — never the open internet.
SERVICE_KEY = os.getenv("ML_SERVICE_KEY", "").strip()
_PUBLIC_PATHS = {"/", "/health", "/docs", "/redoc", "/openapi.json"}


@app.middleware("http")
async def require_service_key(request: Request, call_next):
    if SERVICE_KEY and request.method != "OPTIONS" and request.url.path not in _PUBLIC_PATHS:
        supplied = request.headers.get("x-service-key", "")
        if not hmac.compare_digest(supplied, SERVICE_KEY):
            return JSONResponse({"detail": "Forbidden"}, status_code=403)
    return await call_next(request)


# --- Daily batch scheduler -------------------------------------------------
# Once per day (after BATCH_HOUR local time) build everyone's batch with ECDA.
# A thread is enough for one instance; a multi-instance deploy would use cron.
_batch_state = {"last_date": None, "last_result": None, "last_error": None, "running": False}
BATCH_HOUR = int(os.getenv("BATCH_HOUR", "0"))


def _batch_loop() -> None:
    while True:
        try:
            now = datetime.now()
            today = now.date().isoformat()
            if (
                os.getenv("SUPABASE_URL")
                and _batch_state["last_date"] != today
                and now.hour >= BATCH_HOUR
                and not _batch_state["running"]
            ):
                _run_batch()
        except Exception as exc:  # never kill the loop
            import traceback

            _batch_state["last_error"] = f"{datetime.now().isoformat()} {exc!r}\n{traceback.format_exc()}"
            logging.getLogger("uvicorn.error").warning("daily batch failed: %r", exc)
        time.sleep(30 * 60)


def _run_batch(dry_run: bool = False, budget: Optional[float] = None) -> dict:
    import matching

    _batch_state["running"] = True
    try:
        kwargs = {"dry_run": dry_run}
        if budget is not None:
            kwargs["budget"] = budget
        result = matching.run_daily_batch(**kwargs)
        if not dry_run:
            _batch_state["last_date"] = result["date"]
            _batch_state["last_result"] = result
        return result
    finally:
        _batch_state["running"] = False


def _warm_moderation() -> None:
    """Load the chat-moderation models (MiniLM encoder, classifiers, Detoxify) once.

    Cold, the first /moderate/text took ~20 s — longer than the web app waits —
    so the first chat message after a restart was sent unchecked. Warming in a
    background thread keeps /health instant and makes the first real message fast.
    """
    try:
        import moderation

        moderation.moderate_text("warm up", use_llm=False)
    except Exception:  # never let warm-up take the service down
        pass


def purge_expired_aadhaar() -> dict:
    """Delete Aadhaar uploads + extracted details once their 24 h window passes.

    Keeps only result columns + the fingerprint (CLAUDE privacy). Safe to call
    repeatedly; returns how many rows were purged.
    """
    import db

    sb = db.service_client()
    now = datetime.utcnow().isoformat()
    rows = (
        sb.table("aadhaar_checks")
        .select("id, doc_path, selfie_path")
        .eq("purged", False)
        .lt("purge_at", now)
        .limit(500)
        .execute()
        .data
        or []
    )
    paths = [p for r in rows for p in (r.get("doc_path"), r.get("selfie_path")) if p]
    if paths:
        try:
            sb.storage.from_("aadhaar-uploads").remove(paths)
        except Exception:
            pass  # still clear the DB columns below
    for r in rows:
        sb.table("aadhaar_checks").update(
            {"extracted": None, "doc_path": None, "selfie_path": None, "purged": True}
        ).eq("id", r["id"]).execute()
    return {"purged": len(rows)}


def _purge_loop() -> None:
    while True:
        try:
            if os.getenv("SUPABASE_URL"):
                purge_expired_aadhaar()
        except Exception as exc:  # never kill the loop
            logging.getLogger("uvicorn.error").warning("aadhaar purge failed: %r", exc)
        time.sleep(60 * 60)  # hourly


@app.post("/verify/aadhaar/purge", tags=["safety"])
def verify_aadhaar_purge() -> dict:
    """Manually run the 24 h purge (also runs hourly in the background)."""
    try:
        return purge_expired_aadhaar()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.on_event("startup")
def _start_scheduler() -> None:
    if os.getenv("DISABLE_BATCH_SCHEDULER") != "1":
        threading.Thread(target=_batch_loop, name="daily-batch", daemon=True).start()
    if os.getenv("DISABLE_MODERATION_WARMUP") != "1":
        threading.Thread(target=_warm_moderation, name="moderation-warmup", daemon=True).start()
    if os.getenv("DISABLE_AADHAAR_PURGE") != "1":
        threading.Thread(target=_purge_loop, name="aadhaar-purge", daemon=True).start()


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


class AadhaarVerifyRequest(BaseModel):
    doc_base64: str
    doc_mime: str = "image/jpeg"
    selfie_base64: str
    profile_name: str
    profile_dob: str                 # 'YYYY-MM-DD' from the profile
    liveness_ok: bool = True         # a face was seen in the live camera capture


@app.post("/verify/aadhaar", tags=["safety"])
def verify_aadhaar(req: AadhaarVerifyRequest) -> dict:
    """Automatic Aadhaar check (Phase 17).

    Reads the Secure QR, verifies UIDAI's signature, matches name/DOB/age and the
    QR photo against a live selfie, and returns a verdict plus a non-reversible
    fingerprint. The web route then applies the one-account / blocklist checks.
    No Aadhaar number is ever returned or stored.
    """
    import base64

    import aadhaar

    try:
        doc_bytes = base64.b64decode(req.doc_base64)
    except Exception:
        return {"status": "rejected", "fail_reason": "bad_upload", "checks": {}}

    qr_text = aadhaar.read_qr_text(doc_bytes, req.doc_mime)
    if not qr_text:
        return {"status": "rejected", "fail_reason": "bad_qr", "checks": {},
                "message": "We couldn't read the Aadhaar QR. Upload a clearer photo or the PDF."}
    try:
        parsed = aadhaar.parse_secure_qr(qr_text)
    except ValueError:
        return {"status": "rejected", "fail_reason": "bad_qr", "checks": {},
                "message": "That QR isn't a valid Aadhaar Secure QR."}

    sig_valid = aadhaar.verify_signature(parsed["signed_blob"], parsed["signature"])
    face_distance, liveness_seen = aadhaar.face_check(req.selfie_base64, parsed["photo"])
    liveness_ok = req.liveness_ok and liveness_seen

    status, reason, checks = aadhaar.decide(
        signature_valid=sig_valid,
        extracted=parsed["fields"],
        profile_name=req.profile_name,
        profile_dob=req.profile_dob,
        face_distance=face_distance,
        liveness_ok=liveness_ok,
        require_face=os.getenv("AADHAAR_REQUIRE_FACE", "1") != "0",
    )
    f = parsed["fields"]
    last4 = (f.get("reference_id", "")[:4]) or ""
    fp = aadhaar.fingerprint(f.get("name", ""), f.get("dob", ""), f.get("gender", ""), last4)
    # Minimal extracted set for the 24 h record (deleted by the purge job).
    extracted = {"name": f.get("name", ""), "dob": f.get("dob", ""),
                 "gender": f.get("gender", ""), "last4": last4}
    return {"status": status, "fail_reason": reason, "checks": checks,
            "fingerprint": fp, "extracted": extracted}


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


class SpeechTextRequest(BaseModel):
    text: str
    use_llm: bool = False
    use_muril: bool = True


@app.post("/moderate/speech-text", tags=["safety"])
def moderate_speech_text(req: SpeechTextRequest) -> dict:
    """Abusive-speech check (EN/HI/MR) for the call guard — word list + MuRIL + LLM."""
    import speech_safety

    return speech_safety.classify(req.text, use_llm=req.use_llm, use_muril=req.use_muril)


# ---------------------------------------------------------------------------
# Video-call safety guard (Phase 18). The guard joins a LiveKit room and watches
# both streams; start/stop are triggered by the web app when a call goes live.
# Requires the `livekit` SDK + models (NudeNet, MediaPipe) — all lazy.
# ---------------------------------------------------------------------------
class GuardStartRequest(BaseModel):
    call_id: str
    room_name: str
    user_a: str
    user_b: str


@app.post("/guard/start", tags=["safety"])
async def guard_start(req: GuardStartRequest) -> dict:
    """Launch the AI safety guard for a live call (fire-and-forget)."""
    try:
        from guard import worker

        started = await worker.start_guard(req.call_id, req.room_name, req.user_a, req.user_b)
    except Exception as e:  # livekit/config missing → caller must refuse to connect
        raise HTTPException(status_code=503, detail=f"guard unavailable: {e}")
    return {"started": started}


class GuardStopRequest(BaseModel):
    call_id: str


@app.post("/guard/stop", tags=["safety"])
async def guard_stop(req: GuardStopRequest) -> dict:
    try:
        from guard import worker
    except Exception:
        return {"stopped": False}
    return {"stopped": await worker.stop_guard(req.call_id)}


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
    limit: int = 5000
    force: bool = False


@app.post("/embed/backfill", tags=["matching"])
def embed_backfill(req: BackfillRequest) -> dict:
    """Embed profiles missing an embedding (force=true re-embeds everyone, e.g.
    after switching from the hashing fallback to sentence-transformers)."""
    try:
        import matching

        return matching.backfill_embeddings(limit=req.limit, force=req.force)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class UserRequest(BaseModel):
    user_id: str


class CardsRequest(BaseModel):
    user_id: str
    candidate_ids: List[str] = Field(default_factory=list, max_length=60)


@app.post("/cards", tags=["matching"])
def cards(req: CardsRequest) -> dict:
    """Explainable match cards for specific people (e.g. those who liked you)."""
    try:
        import matching

        return {"cards": matching.pair_cards(req.user_id, req.candidate_ids)}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/embed/user", tags=["matching"])
def embed_user(req: UserRequest) -> dict:
    """Recompute one user's profile embedding (onboarding finish / profile save)."""
    try:
        import matching

        return matching.embed_user(req.user_id)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class BatchRequest(BaseModel):
    dry_run: bool = False
    budget: Optional[float] = None


@app.post("/batch/run", tags=["matching"])
def batch_run(req: BatchRequest) -> dict:
    """Build today's batch for everyone with ECDA (exposure-constrained deferred
    acceptance). dry_run=true only reports ECDA vs one-sided baseline metrics."""
    if _batch_state["running"]:
        raise HTTPException(status_code=409, detail="A batch is already running.")
    try:
        return _run_batch(dry_run=req.dry_run, budget=req.budget)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.get("/batch/status", tags=["matching"])
def batch_status() -> dict:
    return {
        "last_date": _batch_state["last_date"],
        "running": _batch_state["running"],
        "last_result": _batch_state["last_result"],
        "last_error": _batch_state["last_error"],
    }


@app.post("/train/cf", tags=["matching"])
def train_cf() -> dict:
    """Retrain collaborative filtering on the live interaction log."""
    try:
        import matching

        return matching.train_cf_from_db()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


# --- Phase 15/16: research study, readiness, money, coach, observatory -------
class ResponsesRequest(BaseModel):
    responses: List[dict] = Field(default_factory=list)


@app.post("/research/study", tags=["research"])
def research_study(req: ResponsesRequest) -> dict:
    """Full survey analysis: quality filters, descriptives, Cronbach's α,
    KMO/Bartlett + EFA, group differences (Holm-corrected), intention model."""
    import stats

    return stats.survey_report(req.responses)


class ReadinessScoreRequest(BaseModel):
    answers: Dict[str, int]
    used_features: List[str] = Field(default_factory=list)


@app.post("/readiness/score", tags=["readiness"])
def readiness_score(req: ReadinessScoreRequest) -> dict:
    import readiness

    s = readiness.score(req.answers)
    return {**s, "recommendations": readiness.recommend(s, req.used_features), "labels": readiness.LABELS}


class PairsRequest(BaseModel):
    pairs: List[List[float]] = Field(default_factory=list)


@app.post("/readiness/change", tags=["readiness"])
def readiness_change(req: PairsRequest) -> dict:
    import stats

    return stats.readiness_change([(p[0], p[1]) for p in req.pairs if len(p) == 2])


@app.get("/readiness/validation", tags=["readiness"])
def readiness_validation() -> dict:
    """Shows the causal estimators recover a KNOWN effect on simulated data
    (true effect −8 points) — evidence the method works before real data exists."""
    import readiness

    p = readiness.simulate_panel(n=3000, true_effect=-8.0)
    return {"true_effect": -8.0, **readiness.analyze(p["y"], p["d"], p["X"], z=p["z"], baseline=p["baseline"])}


@app.post("/money/simulate", tags=["money"])
def money_simulate(plan: dict) -> dict:
    import money

    try:
        return money.run(plan)
    except (ValueError, TypeError) as e:
        raise HTTPException(status_code=422, detail=str(e))


class ToneRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    rewrite: bool = True


@app.post("/coach/tone", tags=["coach"])
def coach_tone(req: ToneRequest) -> dict:
    import coach

    return coach.rewrite(req.text) if req.rewrite else coach.analyze_tone(req.text)


_observatory_cache: dict = {}


@app.get("/observatory", tags=["research"])
def observatory_report() -> dict:
    """NFHS-3/4/5 state analysis (official DHS data): trend, cross-section,
    first differences, two-way fixed effects."""
    if not _observatory_cache:
        import observatory

        _observatory_cache.update(observatory.report())
    return _observatory_cache


@app.get("/safety/eval", tags=["safety"])
def safety_eval() -> dict:
    """Honest evaluation of the dowry/scam/toxicity models (grouped CV + challenge set)."""
    import json as _json

    path = os.path.join(os.path.dirname(__file__), "models", "safety_nlp_eval.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Run python train.py first.")
    with open(path, encoding="utf-8") as f:
        return _json.load(f)


class DemoReactRequest(BaseModel):
    user_id: str
    demo_user_id: str


@app.post("/demo/react", tags=["demo"])
def demo_react(req: DemoReactRequest) -> dict:
    """A demo persona decides (via the reciprocal model) whether to like back."""
    try:
        import demo

        return demo.react(req.user_id, req.demo_user_id)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class DemoReplyRequest(BaseModel):
    conversation_id: str
    demo_user_id: str


@app.post("/demo/reply", tags=["demo"])
def demo_reply(req: DemoReplyRequest, background: BackgroundTasks) -> dict:
    """Queue an in-character reply from a demo persona (arrives via Realtime)."""
    import demo

    background.add_task(demo.reply, req.conversation_id, req.demo_user_id)
    return {"queued": True}


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
