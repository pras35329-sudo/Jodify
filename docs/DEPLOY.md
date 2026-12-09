# Deploying Jodify (free tier)

This is the Phase 13 deployment guide. Everything uses a **free tier**.

| Layer | Host | Cost |
|---|---|---|
| Web (Next.js) | **Vercel** | Free (Hobby) |
| DB / Auth / Storage / Realtime | **Supabase** (your existing project) | Free |
| ML service (FastAPI, core build) | **Hugging Face Spaces** (Docker) | Free (CPU basic) |
| Video calls | **LiveKit Cloud** (your existing project) | Free |

The ML Space runs the **core** build only (no real embeddings, no video guard) —
matching uses a deterministic hashing fallback, and video calls still work; only
the AI frame-watching guard is off in the cloud. See `services/ml/Dockerfile`.

---

## Prerequisites (accounts you create)

- [x] **Vercel** account (you have this) — sign in with GitHub.
- [ ] **GitHub** repo — the code must be on GitHub; both Vercel and HF pull from git.
- [ ] **Hugging Face** account — https://huggingface.co/join (free).
- [x] **Supabase** project (the one in your `.env`).
- [x] **LiveKit Cloud** project (already configured).

Generate the shared ML secret once and reuse it on both sides:
```bash
python -c "import secrets;print(secrets.token_urlsafe(32))"
```

---

## Step 1 — Push the code to GitHub

From the repo root:
```bash
git add -A
git commit -m "Prepare for deployment"
# create an EMPTY repo on github.com first (no README), then:
git remote add origin https://github.com/<you>/jodify.git   # skip if already added
git push -u origin main
```
`.env`, `.env.local` and `.venv/` are gitignored — confirm no secrets are staged
(`git status`) before pushing.

---

## Step 2 — Deploy the ML service to Hugging Face Spaces

1. https://huggingface.co/new-space → **SDK: Docker**, name e.g. `jodify-ml`,
   visibility **Public** (private Spaces aren't on the free tier). Your URL will be
   `https://<user>-jodify-ml.hf.space`.
2. Push **only the `services/ml/` folder** as the Space repo (its `Dockerfile` +
   `README.md` must be at the Space root):
   ```bash
   git clone https://huggingface.co/spaces/<user>/jodify-ml hf-space
   # copy the service, excluding the local venv / caches / models / secrets
   rsync -a --exclude='.venv' --exclude='__pycache__' --exclude='.pytest_cache' \
         --exclude='models' --exclude='.env' --exclude='.env.*' \
         services/ml/ hf-space/
   cd hf-space && git add -A && git commit -m "Jodify ML core" && git push
   ```
   (No `rsync` on Windows? Copy the folder in Explorer, then delete `.venv`,
   `__pycache__`, `models` and any `.env` from the copy before committing.)
3. In the Space → **Settings → Variables and secrets**, add:

   | Name | Kind | Value |
   |---|---|---|
   | `ML_SERVICE_KEY` | secret | the shared secret from Step 1 |
   | `ALLOWED_ORIGINS` | variable | your Vercel URL (fill after Step 3), e.g. `https://jodify.vercel.app` |
   | `SUPABASE_URL` | secret | your Supabase project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | secret | Supabase service-role key |
   | `LLM_PROVIDER` | variable | `groq` |
   | `GROQ_API_KEY` | secret | free Groq key (console.groq.com) |
   | `GROQ_MODEL` | variable | `openai/gpt-oss-20b` |
   | `MODERATION_LLM` | variable | `on` |
   | `AADHAAR_UIDAI_CERT_PEM` | secret | *(only if demoing Aadhaar)* |
   | `AADHAAR_FINGERPRINT_SECRET` | secret | *(only if demoing Aadhaar)* long random string |

   Do **not** set `LIVEKIT_*` here — the guard isn't in the core build.
4. The Space builds automatically. When it's green, check
   `https://<user>-jodify-ml.hf.space/health` → `{"status":"ok",...}`.

---

## Step 3 — Deploy the web app to Vercel

1. https://vercel.com/new → import your GitHub repo.
2. **Root Directory: `apps/web`** (Vercel auto-detects Next.js and installs the
   npm workspace from the root lockfile — leave build/install commands default).
3. **Environment Variables** (Project → Settings → Environment Variables):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key |
   | `ML_SERVICE_URL` | `https://<user>-jodify-ml.hf.space` |
   | `NEXT_PUBLIC_ML_SERVICE_URL` | `https://<user>-jodify-ml.hf.space` |
   | `ML_SERVICE_KEY` | the shared secret from Step 1 |
   | `LIVEKIT_URL` | `wss://...livekit.cloud` |
   | `LIVEKIT_API_KEY` | LiveKit key |
   | `LIVEKIT_API_SECRET` | LiveKit secret |

4. Deploy. Note the final URL (e.g. `https://jodify.vercel.app`).

---

## Step 4 — Wire the three together

1. **HF Space** → set `ALLOWED_ORIGINS` to your exact Vercel URL (no trailing
   slash) and **Restart** the Space.
2. **Supabase → Authentication → URL Configuration:**
   - **Site URL:** `https://jodify.vercel.app`
   - **Redirect URLs:** add `https://jodify.vercel.app/**` and
     `https://jodify.vercel.app/auth/confirm`
   - If you use Google sign-in, add the Vercel URL to the Google OAuth redirect too.
3. **Supabase → migrations:** make sure every file in `supabase/migrations/` has
   been applied to this project (newest: `0022_blur_by_default.sql`). Apply any
   missing ones in the **SQL Editor**. The `photos` and `call-evidence` storage
   buckets are created by the migrations.

---

## Step 5 — Smoke test

- `https://<user>-jodify-ml.hf.space/health` → ok
- Open the Vercel site → sign up → onboarding → Today's Matches load.
- Send a chat message with a harsh line → **Check tone** flags it (confirms the
  web→ML link + `ML_SERVICE_KEY` + `ALLOWED_ORIGINS` are correct).
- Photos stay blurred until a mutual match.

## Notes / gotchas

- **Free Space sleeps** after inactivity; the first request wakes it in ~20–40 s.
  The tone/moderation/simulator calls have timeouts and fall back gracefully.
- **Matching quality:** the core build uses hashing-based embeddings. For sharper
  semantic matches in the viva, redeploy the Space with
  `requirements-embed.txt` added to the Dockerfile (needs the heavier image).
- **Daily batch:** runs in an in-process thread and won't fire while the Space
  sleeps — trigger it from the admin screen when demoing.
- **Secrets:** never commit `.env*`. Rotate the LiveKit secret and any key that
  was ever pasted in chat/logs.
