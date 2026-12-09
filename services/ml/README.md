---
title: Jodify ML
emoji: 💍
colorFrom: pink
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
short_description: Matching, moderation, coach and research API for Jodify.
---

# Jodify ML service

FastAPI microservice for **Jodify** — an inclusive, AI-powered matrimony
platform (final-year project). This Space runs the **core** build: matching,
chat moderation (dowry / scam / toxicity), the Gottman tone coach, the Future
Together simulator, readiness scoring, the research/clustering endpoints and
Aadhaar Secure-QR verification. Heavy optional extras (real embeddings, the
LiveKit video guard, mediapipe) are left out so it fits the free CPU tier.

## Run locally

```bash
cd services/ml
python -m venv .venv && . .venv/Scripts/activate   # or source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # fill in Supabase + LLM + ML_SERVICE_KEY
uvicorn main:app --reload --port 8000
```

`GET /health` is public; every other endpoint requires the `X-Service-Key`
header matching `ML_SERVICE_KEY` (the Next.js server sends it).

## Configuration (Space → Settings → Variables and secrets)

| Name | Kind | Notes |
|---|---|---|
| `ML_SERVICE_KEY` | secret | Must equal the web app's `ML_SERVICE_KEY`. |
| `ALLOWED_ORIGINS` | variable | Your Vercel URL, e.g. `https://jodify.vercel.app`. |
| `SUPABASE_URL` | secret | Hosted Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | secret | Service-role key (server-side only). |
| `LLM_PROVIDER` | variable | `groq` (free) recommended in the cloud. |
| `GROQ_API_KEY` | secret | Free Groq key. |
| `GROQ_MODEL` | variable | e.g. `openai/gpt-oss-20b`. |
| `AADHAAR_UIDAI_CERT_PEM` | secret | Only if demoing Aadhaar verification. |
| `AADHAAR_FINGERPRINT_SECRET` | secret | Long random string. |

The free Space sleeps after inactivity; the first request after a nap takes
~20–40 s to wake it.
