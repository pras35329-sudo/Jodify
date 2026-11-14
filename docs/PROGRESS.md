# Jodify — Progress Log

A running record of what's built, phase by phase. Updated at the end of each phase.

---

## Phase 2 — Database & Auth ✅ (in review)

**Built**
- **8 SQL migrations** (`supabase/migrations/0001`–`0008`) covering every table:
  profiles, identity (sensitive, owner-only), preferences (with fairness flags),
  photos, questionnaire_answers, blueprint, embeddings (pgvector 384 + HNSW),
  interactions, daily_suggestions, matches, conversations, messages, blocks,
  reports, verifications, moderation_queue, family_links, couple_checkins,
  events, rsvps, survey_responses.
- **Row Level Security** enabled on all tables with per-table policies; helper
  functions `is_admin()`, `is_in_match()`, `is_in_conversation()`.
- **18+ enforcement** via `enforce_adult()` trigger; auto profile creation via
  `handle_new_user()` on signup.
- **Fairness in schema**: caste/religion ranking flags default OFF; no skin-tone
  column anywhere; orientation/gender-history isolated with strict RLS.
- **Auth (web)**: `@supabase/ssr` browser + server clients, session middleware,
  email-OTP login page, `/account` gate, sign-out; shadcn `button/input/label/card`.
  Degrades gracefully when Supabase env is unset. **Production build passes.**

**How to run / test**
- Apply schema: run `supabase/migrations/0001`–`0008` in the Supabase SQL editor
  (or `supabase db reset` locally). See `supabase/README.md`.
- Set `apps/web/.env.local` with the project URL + anon key; add `{{ .Token }}`
  to the Magic Link email template for 6-digit codes.
- `npm run dev` → visit `/login`, sign in with the emailed code → `/account`.

**What's next:** Phase 3 — Profiles & onboarding.

---

## Phase 1 — Foundation ✅

**Built**
- Monorepo with npm workspaces (`apps/*`).
- **Web** (`apps/web`): Next.js 14 (App Router) + TypeScript + Tailwind CSS,
  shadcn/ui-ready (design tokens, `cn()` helper, `components.json`), warm
  inclusive theme with light + dark mode, placeholder landing page.
- **ML** (`services/ml`): FastAPI skeleton with `/` and `/health` endpoints,
  CORS, Dockerfile for Hugging Face Spaces / Render, `requirements.txt`.
- **Supabase** (`supabase/`): folder structure + README (schema in Phase 2).
- `data/`, `notebooks/` scaffolding with READMEs.
- Root `README.md`, `.gitignore`, `.env.example` (web + ml), this progress log.
- Git repository initialized on `main`.

**Not yet built (by design):** database schema, auth, any ML models.

---

## Upcoming

- **Phase 2** — Database & Auth (Supabase migrations, RLS, email/OTP, 18+ check)
- **Phase 3** — Profiles & onboarding
- **Phase 4** — Seed data
- **Phase 5** — Matching engine v1
- **Phase 6** — Matching engine v2 (ML)
- **Phase 7** — Chat & conversation features
- **Phase 8** — Trust & safety
- **Phase 9** — Signature AI features
- **Phase 10** — Family & Couple Mode
- **Phase 11** — Community meetups
- **Phase 12** — Marriage Attitudes Lab
- **Phase 13** — Polish & deploy
