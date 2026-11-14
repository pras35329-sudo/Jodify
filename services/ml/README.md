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

Roadmap (CLAUDE §5.3): `/simulate-future`, `/moderate/text`, `/moderate/image`,
`/verify/face`, `/fraud/score`, `/research/cluster`, `/research/topics`.

## Embeddings

By default a deterministic **hashing fallback** is used (no heavy deps). For real
semantic similarity install `requirements-embed.txt` (sentence-transformers).

## Matching setup (Phase 5)

The DB-backed endpoints need `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`. After
seeding, embed everyone once: `POST /embed/backfill`. Then `/daily-matches`
returns the curated top-5 per user.
