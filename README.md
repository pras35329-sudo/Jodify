# Jodify

> **An inclusive, AI-powered matrimony platform.**
> Final-year research project exploring: *"Why today's generation doesn't want
> to get married — and how technology can remove the barriers."*
>
> Academic demo built entirely on **free tools / free tiers**. Not a commercial product.

Jodify never pressures anyone to marry — staying single is valid. It removes the
real barriers (cost, family pressure, unequal gender roles, fear of the wrong
partner, app burnout, unsafety, LGBTQ+ exclusion) for people who want a life
partner on their own terms and timeline.

## Monorepo layout

```
Jodify/
├─ apps/web/        Next.js 14 (App Router) + TypeScript + Tailwind + shadcn/ui  →  Vercel
├─ services/ml/     Python 3.11 + FastAPI ML microservice                        →  HF Spaces / Render
├─ supabase/        Postgres + pgvector migrations, RLS, seed SQL
├─ data/            datasets (raw gitignored) + processed artifacts
├─ notebooks/       model training & evaluation
└─ docs/            PROGRESS.md, architecture, viva notes
```

## Tech stack (all free)

| Layer | Choice |
|---|---|
| Frontend | Next.js 14 + TypeScript + Tailwind + shadcn/ui (Vercel) |
| Backend / DB / Auth / Storage / Realtime | Supabase (Postgres + pgvector, RLS) |
| ML service | Python 3.11 + FastAPI (HF Spaces / Render) |
| Embeddings | sentence-transformers |
| Recommender | scikit-learn / XGBoost / LightFM + custom Gale–Shapley |
| Explainability | SHAP + LLM |
| LLM | provider-agnostic: Gemini / Groq / Ollama (via `LLM_PROVIDER`) |

## Quick start

**Prerequisites:** Node.js ≥ 18.18, Python 3.11, git.

### 1. Web app

```bash
npm install                 # from repo root (installs workspace deps)
cp apps/web/.env.example apps/web/.env.local
npm run dev                 # http://localhost:3000
```

### 2. ML service

```bash
cd services/ml
python -m venv .venv
.venv\Scripts\Activate.ps1   # Windows PowerShell  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --port 8000   # http://localhost:8000/health
```

### 3. Supabase

Created in **Phase 2**. See [`supabase/README.md`](supabase/README.md).

## Build phases

Built phase by phase — see [`docs/PROGRESS.md`](docs/PROGRESS.md) for status and
`CLAUDE.md` §9 for the full roadmap. **All 13 phases complete.**

- Deployment: [`docs/DEPLOY.md`](docs/DEPLOY.md) (Vercel + HF Spaces + Supabase, all free)
- Algorithm explanations for the viva: [`docs/viva-notes.md`](docs/viva-notes.md)
- Evaluation notebooks: [`notebooks/`](notebooks/)

## Ethics & non-goals

Inclusive by default, privacy & safety first, explainable and fair matching.
Caste/religion/skin tone never drive ML ranking; **skin tone is never collected**.
No payments, no native apps, no real KYC, no disallowed scraping.
