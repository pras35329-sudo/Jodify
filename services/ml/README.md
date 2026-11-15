# Jodify ML service

FastAPI microservice for matching, embeddings, moderation, and research.
Phase 1 ships only health endpoints.

## Run locally

```bash
cd services/ml
python -m venv .venv
# Windows PowerShell:  .venv\Scripts\Activate.ps1
# macOS/Linux:         source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --port 8000
```

- Health check: http://localhost:8000/health
- Interactive docs: http://localhost:8000/docs

## Deploy (free)

- **Hugging Face Spaces** (Docker SDK): the included `Dockerfile` listens on `$PORT` (HF sets `7860`).
- **Render** free web service also works with the same Dockerfile.

## Endpoints

Live now:
- `GET /health`, `GET /llm/status`
- `POST /profile/assist` — AI bio helper (F17)
- `POST /score` — score a pair (components + F2 blueprint comparison + F18 explanation)
- `POST /explain` — explanation only
- `POST /embed` — embed text(s) → 384-dim
- `POST /daily-matches` — run the daily pipeline for a user *(needs Supabase env)*
- `POST /embed/backfill` — embed profiles missing an embedding *(needs Supabase env)*
- `POST /conversation/prompts` — guided conversation starters by stage (F11)
- `POST /moderate/text` — toxicity + scam + anti-dowry (F3)
- `POST /moderate/image` — NSFW (NudeNet if installed, else available=false)
- `POST /verify/face` — selfie vs profile (DeepFace if installed)
- `POST /fraud/score` — fake-profile anomaly (IsolationForest; needs trained model)
- `POST /simulate-future` — Future Together Simulator (F1)
- `POST /talk-to-parents` — talking points for hard family conversations (F8)
- `POST /events/recommend` — meetup recommendations via interest clustering (F14)
- `GET /research/questions` — survey definition
- `POST /research/cluster` — KMeans persona clustering on survey responses
- `POST /research/topics` — topic modelling (BERTopic if installed, else LDA)

Roadmap (CLAUDE §5.3): `/simulate-future`, `/moderate/text`, `/moderate/image`,
`/verify/face`, `/fraud/score`, `/research/cluster`, `/research/topics`.

## Embeddings

By default a deterministic **hashing fallback** is used (no heavy deps). For real
semantic similarity install `requirements-embed.txt` (sentence-transformers).

## Matching setup (Phase 5)

The DB-backed endpoints need `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`. After
seeding, embed everyone once: `POST /embed/backfill`. Then `/daily-matches`
returns the curated top-5 per user.

## Matching engine v2 (Phase 6)

The ranker is now a **hybrid**: structured compatibility + a **reciprocal**
like-model (`reciprocal.py`, LogisticRegression, harmonic-mean of both
directions) + **collaborative filtering** (`cf.py`, LightFM or SVD fallback),
then **fairness re-ranking** (`fairness.py`, MMR diversity + exposure boost,
tracked by Gini). **Gale–Shapley** stable matching lives in `gale_shapley.py`.

Train the models from seed data (writes to `models/`, gitignored):

```bash
pip install -r requirements-train.txt
python train.py
```

`matching.py` auto-loads `models/*.joblib` if present and blends them in;
without them it falls back to compatibility-only (v1). Full evaluation with
baselines, fairness Gini, and a Gale–Shapley stability check is in
`notebooks/01_matching_evaluation.ipynb`.
