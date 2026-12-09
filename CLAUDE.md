# Project: Saath — An Inclusive, AI-Powered Matrimony Platform

> Final Year Project. Research theme: **"Why today's generation doesn't want to get married — and how technology can remove the barriers."**
> Everything must use **free tools / free tiers only**. This is an academic demo, not a commercial product.

---

## 0. How you (Claude) should work on this project

- Build **phase by phase** (see Section 9). Do **not** build everything at once.
- At the start of each phase: show a short plan (files to create, packages, DB changes). Then implement.
- At the end of each phase: list what was built, how to run it, how to test it, and what's next. Then **stop and wait** for my confirmation.
- Keep code clean, typed (TypeScript + Python type hints), and commented where logic is non-obvious (especially ML and matching algorithms — I must explain them in my viva).
- Never hardcode secrets. Use `.env` / `.env.example`.
- Never use paid APIs or services. If a free tier has limits, mention them.
- Write a basic test for every algorithm (matching, scoring, classifiers).
- Keep a running `docs/PROGRESS.md` updated with what's done.
- If something I ask is ambiguous, ask me before writing large amounts of code.

---

## 1. Core idea & ethical stance

The platform does **not** pressure anyone to marry. Staying single is valid. Saath removes the barriers that make young people hesitate — **cost, family pressure, unequal gender roles, fear of the wrong partner, app burnout, unsafety, and exclusion of LGBTQ+ people** — for those who want a life partner on their own terms and timeline.

Design principles:
1. **Inclusive by default** — all genders and orientations.
2. **Privacy & safety first** — especially for women and LGBTQ+ users.
3. **Slow, intentional matching** — quality over infinite swiping.
4. **Explainable AI** — every match says *why*.
5. **Fair** — caste, religion, skin tone are optional and **never** used by ML ranking unless the user explicitly sets them as a preference. Skin tone is never collected.
6. **Research-driven** — every feature maps to a proven cause of marriage hesitancy.

---

## 2. Tech stack (all free)

| Layer | Choice |
|---|---|
| Frontend | **Next.js 14+ (App Router) + TypeScript + Tailwind CSS + shadcn/ui**, deploy on **Vercel** |
| Backend / DB / Auth / Storage / Realtime | **Supabase** (Postgres + **pgvector**, Supabase Auth, Storage for photos, Realtime for chat, Row Level Security) |
| ML microservice | **Python 3.11 + FastAPI**, deploy on **Hugging Face Spaces** (Docker) or Render free |
| Embeddings | `sentence-transformers` (`all-MiniLM-L6-v2` or `BAAI/bge-small-en-v1.5`) |
| Recommender | scikit-learn / XGBoost (reciprocal model), **LightFM** (collaborative filtering), custom **Gale–Shapley** |
| Explainability | **SHAP** + LLM to phrase explanations |
| LLM | Provider-agnostic wrapper supporting **Gemini API free tier**, **Groq free tier**, and **Ollama** (local Llama/Qwen). Select via env var `LLM_PROVIDER` |
| Indian-language text classification | `ai4bharat/IndicBERT` or `google/muril-base-cased` (English + Hinglish) |
| Toxicity | `detoxify` |
| Face verification | `deepface` (selfie vs profile photo) |
| NSFW detection | `nudenet` |
| Fake profile detection | scikit-learn **IsolationForest** |
| Topic modelling | **BERTopic** |
| Clustering | scikit-learn **KMeans** (+ silhouette score) |
| Charts | Recharts (frontend) |
| Data generation | `Faker` + LLM-generated bios |
| Datasets | Kaggle **OkCupid Profiles** dataset, **Columbia Speed Dating** dataset |

Monorepo structure:
```
saath/
  apps/web/            # Next.js frontend
  services/ml/         # FastAPI ML service
  supabase/            # migrations, seed SQL, RLS policies
  data/                # raw + processed datasets (gitignored raw)
  notebooks/           # model training & evaluation notebooks
  docs/                # PROGRESS.md, architecture, viva notes
```

---

## 3. User identity & inclusivity (profile fields)

- **Gender identity:** Woman, Man, Non-binary, Trans woman, Trans man, Genderqueer, Self-describe (free text).
- **Pronouns:** she/her, he/him, they/them, custom.
- **Sexual orientation:** Straight, Gay, Lesbian, Bisexual, Pansexual, Asexual, Queer, Self-describe. (Never shown publicly by default.)
- **Interested in:** multi-select of genders.
- **Relationship intent:** Marriage, Life partnership, Long-term relationship.
- **Marriage timeline:** 0–1 yr, 1–3 yrs, 3–5 yrs, Just exploring.
- **Kids:** Want, Don't want (childfree), Open, Unsure.
- **Profile managed by:** Self, Parent/Guardian, Both (see Family Mode).
- Optional: religion, community/caste, mother tongue, diet, education, profession, city, relocation willingness, height.
- **Never** collect skin tone/complexion.
- Basics: name/display name, DOB (18+ enforced), photos (max 6), bio, interests (tags).

**Privacy controls:**
- **Discreet mode:** profile visible only to users whose preferences match mine and who I'd match with.
- **Photo blur until mutual match** (toggle).
- **Hide from:** my contacts (optional phone-hash matching), my city, my company/college.
- Orientation and gender-history fields hidden from public card unless the user opts in.

---

## 4. Onboarding questionnaires (feed the matching engine)

1. **Values & personality** — short Big Five (IPIP-20 style) + life values (family, career, religion importance, travel, social life).
2. **Life Blueprint** — expectations after marriage:
   - Career after marriage (both work / flexible / one partner at home)
   - Living arrangement (nuclear / joint / near family / flexible)
   - Household chores split (equal / by preference / hire help)
   - Finances (joint / separate / hybrid)
   - Relocation (yes / no / open)
   - Surname change (yes / no / either / not applicable)
   - Caring for parents (shared both sides / my side / their side / discuss)
3. **Financial compatibility** — saver vs spender, debt comfort, who pays for dates, wedding budget preference.
4. **Wedding style** — Court marriage / Small intimate / Traditional / No preference. **"No dowry" pledge** checkbox (badge on profile).
5. **Conflict style** — 6–8 scenario questions (e.g., "Your partner forgets plans with you — you…") classified into styles (Gottman-inspired: collaborative, avoidant, volatile, validating).
6. **Interests** — tag picker.

Store answers in structured tables; compute vectors for similarity.

---

## 5. Matching engine (ML service)

### 5.1 Pipeline
1. **Hard filters** (SQL): mutual gender/orientation compatibility, age range, timeline overlap, kids compatibility, dealbreakers, blocked users, discreet-mode rules.
2. **Candidate generation**: pgvector cosine similarity on profile embeddings (bio + interests + values).
3. **Compatibility score** per pair = weighted sum of:
   - values/personality similarity
   - Life Blueprint alignment (mismatch penalties)
   - financial compatibility
   - conflict-style compatibility
   - semantic bio similarity
   - collaborative-filtering score (LightFM, from likes/skips/replies)
4. **Reciprocal score**: `score = harmonic_mean(P(A likes B), P(B likes A))`. Train the "likes" model on the **Speed Dating dataset** + simulated interactions.
5. **Fairness re-ranking**: MMR for diversity + exposure-fairness so less-popular profiles still get seen. Track exposure Gini coefficient.
6. **Daily curated batch**: run **Gale–Shapley stable matching** on the re-ranked preference lists to produce **max 5 matches/day per user**.

### 5.2 Explainability
- For each match, compute top contributing factors (SHAP on the reciprocal model + blueprint alignment).
- LLM turns factors into a short card: *"You matched because you both want to settle in Pune, love trekking, and agree on splitting chores equally."*

### 5.3 Endpoints (FastAPI)
- `POST /embed` — embed profile text
- `POST /score` — score a pair
- `POST /daily-matches` — run the daily pipeline (callable via cron / manual button in admin)
- `POST /explain` — explanation for a pair
- `POST /simulate-future` — Future Together Simulator
- `POST /moderate/text` — toxicity + scam + dowry detection
- `POST /moderate/image` — NSFW check
- `POST /verify/face` — selfie vs profile photo match
- `POST /fraud/score` — fake profile anomaly score
- `POST /research/cluster` — persona clustering on survey data
- `POST /research/topics` — BERTopic on a text corpus

---

## 6. Feature list (each feature mapped to a cause of marriage hesitancy)

| # | Feature | Solves | Notes |
|---|---|---|---|
| F1 | **Future Together Simulator** | Fear of wrong partner | LLM takes both users' Blueprints + financial + conflict answers and simulates a realistic month (budget, festival with in-laws, career move, disagreement). Outputs: likely friction points, strengths, 3 discussion questions. Only available after mutual match. Clearly labelled as "a conversation starter, not a prediction." |
| F2 | **Life Blueprint mismatch detection** | Gender roles / loss of independence | Highlights alignments ✅ and mismatches ⚠️ before matching; heavy mismatches lower the score. |
| F3 | **Anti-dowry chat AI** | Dowry / financial pressure | Classifier (English + Hinglish) flags dowry/gift demands in chat → private warning to the recipient, report button, info card about the Dowry Prohibition Act, 1961. Build a small labelled dataset (synthetic + manual) and fine-tune IndicBERT/MuRIL; fallback to keyword rules. |
| F4 | **Financial compatibility + Simple-wedding preference** | Money / wedding cost | Used in scoring; "No dowry" pledge badge. |
| F5 | **Timeline matching** | Not ready yet / pressure | Only match overlapping timelines. "Just exploring" users never see "marriage-urgent" users. |
| F6 | **Kids preference hard filter** | Childfree acceptance | |
| F7 | **Family Mode with consent** | Family pressure | Parent account linked to child's account. Parent can *suggest* profiles; only the user can *accept/like/chat*. Parent can't see chats. User can revoke link anytime. |
| F8 | **"Talk to parents" AI helper** | Family pressure | LLM generates respectful talking points in English/Hindi for difficult conversations (later timeline, intercaste/interfaith match, childfree, LGBTQ+ — the last with safety tips and "only if you feel safe" guidance). |
| F9 | **Slow matching (5/day)** | Choice overload / burnout | No infinite swiping. Must like/pass on today's batch. Limit on open conversations (e.g., 5). |
| F10 | **Polite closure / anti-ghosting** | Ghosting / burnout | One-tap respectful goodbye templates; responsiveness score (private, used in ranking). |
| F11 | **Guided conversation stages** | Shallow connection | Stages: Light → Values → Future. AI suggests prompts from shared interests; includes the "36 questions" set in the Values stage. |
| F12 | **Conflict-style compatibility** | Fear of wrong partner | From onboarding scenarios. |
| F13 | **Trust & safety suite** | Safety / dishonesty | Selfie verification badge (DeepFace), NSFW blur on images (NudeNet), toxicity filter (Detoxify), scam detection (money requests, crypto, off-platform links), age-consistency check, IsolationForest fake-profile score, block/report, admin moderation queue. |
| F14 | **Community meetups** | Prefer real-life connection | Admin/users create small group events (trek, book club, cooking) by city. Recommend events via KMeans clusters of interests + compatible attendees. RSVP, capacity. |
| F15 | **LGBTQ+ inclusive design** | Exclusion | Identity fields, discreet mode, photo blur, "Life partnership" intent, info page on legal rights/options in India (e.g., joint accounts, nominees, wills) with a disclaimer that it's not legal advice. |
| F16 | **Couple Mode** | Long-term success | After both mark "We're together": monthly relationship check-ins (mood, communication, goals), sentiment trend chart, premarital counselling resources. |
| F17 | **AI profile helper** | Weak profiles | LLM suggests bio improvements from user's answers; user edits before saving. Never auto-posts. |
| F18 | **Explainable match cards** | Trust in AI | See 5.2. |

---

## 7. Research module — "Marriage Attitudes Lab"

1. **Anonymous survey** (separate from profile, optional, consent screen): ~20 Likert questions on reasons for hesitation (finance, family pressure, gender roles, fear of divorce, career, independence, childfree, mental health, app fatigue, safety, exclusion), plus age group, gender, city tier. Shareable public link so classmates can fill it without an account.
2. **Persona clustering**: KMeans (choose k via elbow + silhouette) → label personas like *Financially not ready, Family-pressured, Career-first, Freedom-seeker, Childfree, Excluded (LGBTQ+), Ready-but-burnt-out*.
3. **Topic modelling**: BERTopic on a public text corpus about marriage attitudes (I will provide the CSV in `data/raw/`; do not scrape sites that forbid it). Output top topics + representative keywords.
4. **Dashboard** (`/research`): charts by gender, age, city tier; persona distribution; topics; comparison of survey vs topic-model results.
5. **Persona → feature mapping**: each persona card shows which Saath features address it (e.g., Financially not ready → F4, F5).

---

## 8. Data & evaluation

**Seed data:**
- Script to generate **2,000–5,000 synthetic users** with diverse genders, orientations, cities, blueprints, and LLM/Faker bios. Ensure ~15–20% LGBTQ+ representation so the matching can be demonstrated.
- Simulated interactions (likes, passes, replies) based on hidden "true" compatibility + noise, for training CF and the reciprocal model.
- Loaders for OkCupid (bio/embedding experiments) and Speed Dating (reciprocal model training).

**Evaluation notebooks** (`notebooks/`), each with clear plots for my report:
- Matching: Precision@K, Recall@K, NDCG@K, **reciprocal hit rate**, compared against baselines (random, filters-only, content-only, CF-only, hybrid).
- Fairness: exposure Gini before vs after re-ranking.
- Gale–Shapley: stability check (no blocking pairs).
- Classifiers (dowry, scam, toxicity): precision, recall, F1, confusion matrix.
- Fake profile detection: ROC-AUC on synthetic fake profiles.
- Clustering: silhouette score, persona sizes.
- User study template: a feedback form (match quality 1–5, feature usefulness) for 20–30 testers.

---

## 9. Build phases

**Phase 1 — Foundation**
Monorepo setup, Next.js + Tailwind + shadcn, Supabase project config, FastAPI skeleton with health check, `.env.example`, README with run instructions.

**Phase 2 — Database & Auth**
Supabase migrations for all tables (users/profiles, identity, preferences, questionnaire answers, blueprint, embeddings with pgvector, interactions, matches, conversations, messages, reports, verifications, family_links, events, rsvps, survey_responses, couple_checkins, moderation_queue). Row Level Security policies. Email/OTP auth. 18+ check.

**Phase 3 — Profiles & onboarding**
Multi-step onboarding (identity → basics → photos → questionnaires → blueprint → privacy settings). Profile view/edit. Privacy controls. AI profile helper (F17).

**Phase 4 — Seed data**
Synthetic user generator, interaction simulator, dataset loaders.

**Phase 5 — Matching engine v1**
Hard filters, embeddings, compatibility score, daily 5 matches, like/pass, mutual match. Explainable match cards (F18), Blueprint mismatch view (F2), timeline & kids filters (F5, F6).

**Phase 6 — Matching engine v2 (ML)**
Reciprocal model, LightFM, fairness re-ranking, Gale–Shapley. Evaluation notebook with baselines.

**Phase 7 — Chat & conversation features**
Realtime chat (Supabase Realtime), guided stages (F11), polite closure (F10), conversation limits (F9).

**Phase 8 — Trust & safety**
Text moderation (toxicity, scam, **anti-dowry F3**), image moderation, selfie verification, fake-profile score, report/block, admin moderation queue.

**Phase 9 — Signature AI features**
Future Together Simulator (F1), Talk-to-parents helper (F8), financial + conflict compatibility (F4, F12).

**Phase 10 — Family Mode & Couple Mode**
F7 and F16.

**Phase 11 — Community meetups**
F14 with clustering-based recommendations.

**Phase 12 — Marriage Attitudes Lab**
Survey, clustering, BERTopic, research dashboard, persona→feature mapping.

**Phase 13 — Polish & deploy**
Responsive UI, accessibility, dark mode, landing page explaining the research problem, LGBTQ+ rights info page, deploy (Vercel + HF Spaces + Supabase), demo admin account, `docs/viva-notes.md` explaining every algorithm in simple language.

---

## 10. UI/UX notes

- Warm, modern, respectful design — not the cluttered look of traditional matrimony sites.
- Never use "Bride/Groom" toggles; use inclusive language everywhere.
- Mobile-first.
- Landing page tells the story: **Problem (data) → Causes → How Saath helps.**
- Pages: Landing, Auth, Onboarding, Today's Matches, Match detail (explanation + blueprint comparison + simulator), Chats, Events, Family Mode, Couple Mode, Research Lab, Settings/Privacy, Safety Centre, Admin.

---

## 11. Non-goals (don't build)

- Payments / premium plans.
- Native mobile apps.
- Scraping websites that forbid it.
- Online UIDAI authentication (e-KYC / OTP) or storing the Aadhaar number.

**Identity verification (Phase 17, approved 2026-12-09):** Jodify *does* verify
identity via **automatic Aadhaar offline (Secure-QR) verification** — read the
signed QR, check UIDAI's signature locally, match name/DOB/age/face, with explicit
consent, admin-only access to the document, and **deletion of all Aadhaar details
within 24 hours** (only a verified flag + a one-way fingerprint remain). This is
offline verification under the Aadhaar (Amendment) Act 2019, not online KYC.
