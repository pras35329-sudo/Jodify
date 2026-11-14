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

## Endpoints (roadmap — CLAUDE.md §5.3)

Added phase by phase: `/embed`, `/score`, `/daily-matches`, `/explain`,
`/simulate-future`, `/moderate/text`, `/moderate/image`, `/verify/face`,
`/fraud/score`, `/research/cluster`, `/research/topics`.
