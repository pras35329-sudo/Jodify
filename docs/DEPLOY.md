# Deploying Jodify (all free tiers)

Three pieces: **Supabase** (DB/auth/storage/realtime), **Vercel** (Next.js web),
**Hugging Face Spaces** (FastAPI ML). Nothing here costs money.

## 1. Supabase

1. Create a free project at https://supabase.com.
2. **SQL Editor** → run `supabase/migrations/0001` … `0017` in order
   (or `supabase db push` with the CLI linked). `0014`–`0017` are the Phase 14
   privacy/security hardening — don't skip them.
3. **Authentication → Email templates → Magic Link**: include the token so the
   app's 6-digit OTP works, e.g. `Your Jodify code is: {{ .Token }}`.
4. Storage: migration `0009` creates the private `photos` bucket automatically.
5. Copy these from **Project Settings → API**:
   - Project URL, anon/publishable key → web
   - service-role/secret key → web (server-only) + ML

## 2. ML service → Hugging Face Spaces (Docker)

1. Create a new **Space** → SDK: **Docker**.
2. Push the contents of `services/ml/` (the `Dockerfile` listens on `$PORT`=7860).
3. In the Space **Settings → Variables and secrets**:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `LLM_PROVIDER` (`groq` | `gemini` | `ollama`) + the matching API key
     (`GROQ_MODEL=openai/gpt-oss-20b`, `GEMINI_MODEL=gemini-flash-latest` — free
     tiers retire models, so list live ones before changing these)
   - `ML_SERVICE_KEY` = a long random secret (**required in production** — the
     service rejects requests without it; the same value goes in Vercel)
   - `ALLOWED_ORIGINS` = your Vercel URL
4. Real semantic embeddings + NSFW screening (recommended):
   `pip install torch --index-url https://download.pytorch.org/whl/cpu` then
   `pip install -r requirements-embed.txt nudenet`. Without them the hashing
   fallback is used and photos aren't auto-screened.
5. After seeding, call `POST /embed/backfill` with `{"force": true}` once so every
   profile has a real embedding. The daily ECDA batch runs itself after
   `BATCH_HOUR`; `POST /batch/run {"dry_run": true}` reports its fairness metrics.
   Render's free web service works with the same Dockerfile as an alternative.

## 3. Web → Vercel

1. Import the repo; set **Root Directory** to `apps/web`.
2. Environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `ML_SERVICE_URL` = your HF Space URL (server-only)
   - `ML_SERVICE_KEY` = the same secret as the ML service (server-only)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; moderation, photo signing, admin, data export/delete)
3. Deploy.

## 4. Seed data (optional, for the demo)

```bash
cd services/ml
pip install -r seed/requirements-seed.txt
python -m seed.run generate --users 3000
export SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
python -m seed.run load --limit 200     # users + interactions + survey responses
python train.py                          # reciprocal, CF, dowry, fraud models
```

## 5. Demo admin account

Sign in once to create your profile, then in the Supabase SQL Editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

You can now open `/admin/moderation` and `/research`.

## Free-tier limits to mention

- Supabase free: 500MB DB, 1GB storage, pauses after inactivity.
- HF Spaces free: CPU, sleeps when idle (first request wakes it).
- Groq/Gemini free tiers: rate-limited; the app falls back to templates if a call fails.
