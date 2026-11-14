# Jodify — Progress Log

A running record of what's built, phase by phase. Updated at the end of each phase.

---

## Phase 1 — Foundation ✅ (in review)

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
