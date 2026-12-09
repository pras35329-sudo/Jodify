# Jodify — Progress Log

A running record of what's built, phase by phase. Updated at the end of each phase.

---

## Final report (black book) — drafted, not yet compiled

- LaTeX source in `docs/report/` (VJTI format: front matter, Ch 1–9, Appendices A–D).
  Charts and diagrams are TikZ/pgfplots built from the project's real numbers; screenshots
  go in `docs/report/figures/`.
- Open items (shown in red `\fillin{}` markers): guide/HOD names, dates, Google Forms
  results and questions, user-study numbers, the full ECDA citation.
- See `docs/report/README.md` for compile steps and the source of every number.
- Screenshots for the final report (`latex/fyp.tex`) captured from the running app into
  `latex/figures/` (2026-12-07).

## Phase 18 — Safe video calls + AI safety guard ✅ (2026-12-09, in review)

Opt-in video calls between matched, **both-verified** users, watched in real time
by a server-side AI guard. All free tools (LiveKit OSS / free tier). Builds on
Phase 17 verification. See `docs/PLAN_verification_and_video_calls.md`.

**Eligibility** (`can_call()` RPC, migration `0021_video_calls.sql`)
- A call needs: mutual match, open chat at the **Values/Future** stage, **both users
  Aadhaar-verified**, neither sanctioned, not a blocked pair — re-checked when the token
  is minted so a fresh ban blocks the connection.

**Call flow** (Next.js API routes + LiveKit)
- `POST /api/calls/request` (caller consent) → `respond` (callee accept/decline + consent)
  → `token` (mint LiveKit JWT) → `end`. Realtime on `calls` rings the callee.
- Caller + callee **both consent to AI monitoring** before the call connects.
- The guard is started **before anyone joins**; if it can't run, the call is refused
  (an unmonitored call is never allowed).

**AI safety guard** (`services/ml/guard/`, `POST /guard/start|stop`)
- A hidden LiveKit participant samples video (~1 fps) and audio:
  - **Nudity** — NudeNet on frames; 2-of-3 exposed frames → end call + temporary ban.
  - **Obscene gesture** — MediaPipe Hand Landmarker geometry (`gestures.py`); middle-finger
    3× in 5 s → end call.
  - **Abusive speech** — speech→text → `speech_safety.classify` (EN/HI/MR word list +
    MuRIL abusive model + optional LLM); severe → end + ban, else warn-then-end.
- On a violation: ends the call, saves **only the 30 s evidence span** to the private
  `call-evidence` bucket, raises a **temporary** suspension (pending review) and a
  `call_violations` row. Permanent bans stay an admin decision.
- All detector/SDK imports are **lazy**, so the ML service and test suite run without
  LiveKit / MediaPipe / NudeNet installed.

**Admin** — `/admin/calls` shows each violation with the evidence frames and a link to the
offender's page to overturn or make the ban permanent.

**Testing** — 19 new ML tests (`tests/test_call_guard.py`: gesture geometry, EN/HI/MR
wordlist incl. no-substring false positives, the full decision engine) → **ML tests
124/124**. `tsc` + `next lint` clean. Live LiveKit wiring is written but can't be executed
in this environment (no media server) — the pure algorithms are unit-tested.

**Migration** `0021_video_calls.sql`; **env** `LIVEKIT_URL/API_KEY/API_SECRET` (+ guard
tuning). Optional deps commented in `requirements.txt`.

**Next:** Phase 19 — polish, demo script, and deploy notes for the call feature.

---

## Phase 17 — Aadhaar verification & admin console ✅ (2026-12-09, in review)

Identity verification to make Jodify safe and adults-only; the foundation for
Phase 18 (video calls). All free tools. See `docs/PLAN_verification_and_video_calls.md`.

**Automatic Aadhaar check** (`services/ml/aadhaar.py`, `POST /verify/aadhaar`)
- Reads the Secure QR from a photo/PDF (zxing-cpp / pypdfium2), decodes the payload,
  and **verifies UIDAI's RSA-2048/SHA-256 signature** with `cryptography` (real crypto —
  a tampered byte fails). No online UIDAI call.
- Auto-verifies only if **all** pass: signature valid, age ≥ 18, DOB matches profile,
  name match ≥ 85 (`rapidfuzz`), live-selfie vs QR photo (DeepFace), not reused, not
  blocklisted. Any failure → auto-reject with a reason; the user retries (≤ 5/day).
- **Privacy:** document + extracted details stored privately, visible to the admin only,
  and **purged after 24 h** (hourly job) — only `verified` + a one-way HMAC fingerprint
  remain. The fingerprint stops one Aadhaar verifying two accounts and blocks banned people.
  Aadhaar number is never stored.
- **Gating:** chat (DB trigger `enforce_message_rules`) now requires **both** users verified
  and un-sanctioned; the app shows a "verify to unlock chat & calls" banner.

**Admin console** (`/admin/*`, role-gated layout)
- Dashboard (users, verified %, awaiting-review counter, bans, reports, queue, ML health);
  verifications log (24 h document review via signed URLs); user search + detail with
  actions; append-only audit log.
- Sanctions model (`user_sanctions`, `identity_blocklist`): temporary (pending review) /
  permanent bans, applied at the auth level via Supabase `ban_duration`; **AI only ever
  raises temporary bans — permanent is always an admin decision** (single admin), every
  action audited. RPCs are SECURITY DEFINER + `is_admin()`-gated.

**Migration** `0020_identity_verification.sql`; **env** `AADHAAR_UIDAI_CERT_PEM`,
`AADHAAR_FINGERPRINT_SECRET` (+ `AADHAAR_REQUIRE_FACE=0` for a demo without DeepFace).

**Testing** — 11 new ML tests (`tests/test_aadhaar.py`: sign/verify round-trip, tamper
detection, every decision rule, fingerprint) → **ML tests 105/105**. Verified **end-to-end
over HTTP**: a generated QR image → read → signature-verified → `verified`; name mismatch →
rejected. `tsc` + `next lint` clean.

**Next:** Phase 18 — safe video calls (LiveKit + AI safety guard). **Built** — see above.

---

## Bug fixes (2026-12-07)

- **Chat hydration error:** `Badge` rendered a `<div>`, which sat inside a `<p>` in the
  chat header (invalid HTML → React hydration failure). `Badge` is now a `<span>`.
  All main pages load with 0 console errors.
- **Greetings flagged as dowry:** the legacy char-n-gram dowry model scored "hii" at 0.505
  (just over 0.5): it had never seen a greeting, and "hi" also occurs inside Hinglish demand
  words ("chahiye", "shaadi"). Added greeting/small-talk negatives to `dowry.py`, retrained
  `models/dowry.joblib` (same split as `train.py`); "hii" now 0.20, real demands still caught.
  Two regression tests added (`tests/test_safety.py`) → ML tests 81/81.
- **LLM chat moderation (dowry / gift demands):** every chat message now goes through
  rules → LLM judge → trained classifiers (`services/ml/llm_moderation.py`, `moderation.py`).
  Explicit dowry terms are always flagged (the LLM can't clear them); otherwise the LLM
  (temperature 0, 6 s timeout, JSON verdict, message fenced in `<message>` tags, verdict cache)
  decides; if the LLM is off/slow/rate-limited, the classifiers decide as before. On 17
  hand-picked messages: classifiers alone 11/17, full pipeline 17/17 (catches indirect asks
  like "a 2BHK in Pune from your father…", clears "save money before the wedding").
  Models now warm up at ML-service start (cold first call was ~22 s). `MODERATION_LLM=on|off`.
  13 new tests (`tests/test_llm_moderation.py`, LLM mocked) → ML tests 94/94.

---

## Phase 16 — From app to research (answers the title with evidence) ✅ (in review)

Driven by a "professor's evaluation": strong engineering, but no real data, a
leaky classifier metric (F1 = 1.00), and SHAP promised but missing. Fixed:

**RQ1–RQ4 · Hesitation survey + statistics** (`stats.py`, migration `0019`)
- Survey v2: marriage-intention outcome, attention check, education/work/relationship
  status, completion time, WhatsApp share. Seeded rows flagged `is_synthetic` and never
  mixed with real data (DB trigger).
- Quality filters → descriptives → Cronbach's α → KMO/Bartlett → EFA (varimax) →
  Mann–Whitney / Kruskal–Wallis (Holm) → **logistic regression of intention to marry on
  barriers (odds ratios, 95% CI)**. Live on `/research` with a Real / Synthetic switch.

**Population "why" · Marriage Observatory** (`observatory.py`, `/observatory`)
- Official NFHS-3/4/5 state data via the DHS Program API (`observatory_fetch.py`).
- Findings: +1 SD women's secondary education ↔ **+1.40 yrs** median marriage age
  (35 states after dropping the composite J&K-Ladakh row; p < .001, R² = .555); first
  differences NFHS-4→5 +0.059 yrs / pp (p = .073, n.s.); two-way fixed effects
  +0.31 yrs / 10 pp (p = .092, n.s.). Kerala marries earlier than
  education predicts — education isn't the whole story.

**Safe conversations NLP, done honestly** (`safety_nlp.py`)
- 1,148 English + Hinglish messages / 70 templates with hard negatives; grouped CV by
  template (no leakage) + 45 hand-written challenge messages.
- Macro-F1 — rules 0.67 / **0.30** challenge; TF-IDF+LR 0.74 / 0.79; MiniLM+LR 0.65 / 0.78;
  **ensemble 0.75 / 0.90 (deployed)**. Now catches indirect demands ("a Honda City would
  be a nice gesture from your side"); "no dowry" never flagged.

**Explainability** — exact linear SHAP for the reciprocal model (verified equal to the
`shap` library), shown on every match card. A spurious feature (hard-clash count got a
positive weight from synthetic data) was found via SHAP and removed.

**Barrier tools** — Money Map (Monte Carlo, 4,000 futures, sensitivity levers), Soft
start-up coach (Four Horsemen classifier + rewrite, also inside chat), Readiness Index
check-ins with recommendations (removable barriers only; priorities respected).

**RQ5 · Does it help?** — blind in-app study (AI vs random, text-only, SUS), readiness
before/after, AIPW + encouragement-design estimators validated on simulated data
(true −8.0 → AIPW −8.36 vs naive −10.55). Protocol: `docs/STUDY_PROTOCOL.md`.

**Testing** — ML unit tests **94/94**; Phase 16 end-to-end **30/30** (pages, survey →
analysis, readiness, money, tone, blind study, SHAP, feature logging; test data cleaned up).

**Next:** collect ≥150 real survey responses + 20–30 study participants (calendar time),
then write the Results chapter from `/research`.

---

## Phase 15 — Readiness Lab engines (partial; folded into Phase 16) ✅

`readiness.py` (index, recommendations, AIPW, T-learner, encouragement/Wald,
simulation), `money.py` (Monte Carlo), `coach.py` (premarital modules + Four Horsemen).
Family Table mediator and the full Together Course are **future work** by design.

---

## Phase 14 — Real-world hardening, Matching v3, UI/UX ✅ (in review)

A full audit of the finished app found real bugs: privacy leaks, security holes,
broken flows and algorithm flaws. All are fixed and covered by tests.

**14A · Security & privacy** (migrations `0014`–`0017`)
- 🔴 `profiles` was readable in full (DOB, full name, religion, caste) by **any**
  signed-in user → raw rows are now owner/admin only; others are read through the
  new **`profile_cards`** view (age, not DOB; no caste/religion/full name/workplace),
  filtered by `can_view_profile()` (suggested to you, matched, liked you, family).
- 🔴 Chat moderation could be bypassed by inserting into `messages` directly →
  the moderated `/api/chat/send` route is now the only writer.
- 🔴 A participant could rewrite a match's `user_a/user_b` (forge a match with a
  stranger) and mark "we're together" alone → matches are changed only via
  definer RPCs; Couple Mode needs **both** people (`request_couple`).
- 🔴 Users could self-grant a "Verified" badge, un-hide their own NSFW-flagged
  photo, and reopen a chat the other person closed → DB triggers prevent all three.
- 🟠 Saved-but-never-enforced privacy settings now work: **photo blur until match**
  (server-side signing; no URL ever reaches the browser), **discreet mode** (only
  people you liked can see you), **hide from my city / workplace**.
- 🟠 Gender history no longer leaks on cards (trans women shown as women unless the
  user opts in); matching treats "women" as including trans women (inclusive).
- 🟠 `match_candidates` could be called for other users; `acceptable_intents` was
  ignored; couples stayed in discovery; its semantic `ORDER BY` silently sorted by
  a NULL plpgsql variable (name clash) → all fixed.
- 🟠 User reports never reached moderators → reports route into the admin queue;
  3 distinct reporters auto-pause a profile. Admins now see the message text,
  flagged photo, or selfie-vs-photo side by side, and actions really act.
- ML service now requires a shared `ML_SERVICE_KEY` (its endpoints accept user ids).
- **Data rights (India DPDP Act 2023):** download my data (JSON) + delete account.

**14B · Matching engine v3** (research-grounded — see viva notes §19–§23)
- Blueprint: per-field compatibility tables + importance + hard-clash penalty.
  Fixed a logic bug: "my side" + "their side" for caring for parents *agree*.
- Conflict style re-scored from Gottman's 5-type study (same-style stable;
  volatile × avoidant = demand–withdraw, the riskiest).
- Personality weight 0.13 → 0.06 (Dyrenforth et al. 2010: similarity < 0.5% of
  satisfaction); IDF-weighted interests; new soft **life-goals** component.
- Observed reciprocity (they already liked you ⇒ P = 1), CF only for known users,
  private responsiveness factor (F10). Liked/passed cards no longer reappear.
- **ECDA daily batch** (Sekiya et al. 2026): exposure-constrained deferred
  acceptance on δ = P(u→v)·P(v→u) with receiver budgets in *expected likes*.
  Live data: likes Gini **0.306 → 0.195**, effective matches **75.2 → 76.6**.
- Real **sentence-transformers** embeddings (MiniLM, 384-d) — computed on
  onboarding finish and profile save; training bios embedded too.
- LLM: dead Groq/Gemini models replaced; automatic fallback across providers.
- **Demo personas**: labelled seed profiles like back via the reciprocal model
  and chat in character (with guardrails), so one tester can exercise everything.

**14C · Product & UX**
- New design system: **Fraunces** (display) + **Plus Jakarta Sans** (UI) +
  Noto Sans Devanagari; ivory/ruby/marigold palette; aubergine dark mode.
- App shell: desktop top bar + mobile bottom tabs with live badges and new-message
  toasts; Home dashboard with profile strength; redesigned landing + split login.
- Matches: **Likes you** / **Today** / **Waiting on them**, undo pass, photo
  carousel, 3-state Blueprint view, "worth talking about" notes.
- Chats: avatars, unread dots, timestamps, read receipts, typing indicator,
  report/block menu, double-send protection.
- Onboarding validation + resume; profile hub (photos, bio + AI helper, selfie
  verification, instant privacy toggles); NSFW photo screening (NudeNet);
  Safety Centre with India helplines; 404 / error / loading states.

**Testing**
- ML unit tests **62/62** (11 new: ECDA, Gottman, parents perspective, IDF…).
- End-to-end smoke tests against the running app as signed-in users:
  **39/40 + 15/15** (the one "fail" is Next's soft-404 status; UI verified).
- RLS attack tests with the anon key: all holes confirmed closed.

**How to run** — apply migrations `0014`–`0017`, set `ML_SERVICE_KEY` in both env
files, `pip install` CPU torch + `sentence-transformers` + `nudenet`, run
`python train.py`, start both services, then `POST /embed/backfill {"force":true}`.

---

## Phase 13 — Polish & deploy ✅ (in review)

**Built**
- **Dark mode**: theme toggle + no-flash init script (respects saved/system theme);
  available on the landing page and the account hub.
- **Story landing** (`/`): Problem → Causes → **How Jodify helps**, each barrier
  mapped to its feature codes; principles; footer links. No fabricated statistics.
- **`/rights`**: LGBTQ+ legal options in India (joint accounts, nominees, wills,
  POA, live-in) with a clear "not legal advice" disclaimer.
- **Docs**: `docs/DEPLOY.md` (Vercel + HF Spaces + Supabase, all free; demo-admin
  SQL) and `docs/viva-notes.md` (every algorithm in plain language with the numbers).
- A11y/responsive: semantic headings, aria-labels on icon buttons, focus rings,
  mobile-first layouts throughout. **Build passes (26 routes).**

**How to run / test**
- `npm run dev`; toggle dark mode from the landing/account; visit `/rights`, `/survey`.
- Deploy per `docs/DEPLOY.md`; set a demo admin with the SQL snippet there.

**Project complete — all 13 phases done.**

---

## Phase 12 — Marriage Attitudes Lab ✅

**Built**
- **ML** `research.py`: ~20-item Likert survey, synthetic survey generator,
  **KMeans persona clustering** (k via silhouette → 7 labelled personas, each
  mapped to the features that address it), **topic modelling** (BERTopic if
  installed, else sklearn LDA). Endpoints `/research/questions`,
  `/research/cluster`, `/research/topics`. **4 new tests** (51 total).
- **Seed**: `seed.run generate` now also writes `seed_survey.jsonl`; the Supabase
  loader inserts survey responses.
- **Web**:
  - Public, no-account **`/survey`** (consent + 20 Likert items + demographics) →
    `survey_responses` (anon insert, RLS requires consent). Shareable link; also
    linked from the landing page.
  - **`/research`** dashboard — demographics bar charts, **persona distribution**
    (KMeans via ML), and **persona → feature** mapping cards. Reads survey data via
    the service role (admin-only RLS).
  - **Build passes (25 routes).**
- `notebooks/03_research_lab.ipynb` — **executed**: elbow + silhouette (best k=7),
  **ARI 0.831** persona recovery, coherent LDA topics.

**How to run / test**
- Share `/survey` (works with no account) or load synthetic via the seed loader.
- `/research` (needs the web service-role key) shows personas + charts.
- ML tests: `pytest`.

**What's next:** Phase 13 — Polish & deploy.

---

## Phase 11 — Community meetups ✅

**Built**
- Migration `0013`: capacity-aware `rsvp_to_event()` (going → waitlist when full)
  and `cancel_rsvp()` (promotes the earliest waitlisted attendee).
- **ML**: `clustering.py` (KMeans on multi-hot interest vectors, k chosen by
  silhouette), `events_reco.py` (rank by city + shared-interest attendees +
  same-cluster fraction), `POST /events/recommend`. **3 new tests** (47 total).
- **Web**: `/events` — browse by city, **create** meetups, **RSVP / waitlist /
  cancel**, and a **"Recommended for you"** strip from `/api/events/recommend`.
  Nav wired; **build passes (23 routes).**

**How to run / test**
- Apply `0013`. Create an event, RSVP from another account; fill capacity → next
  RSVP is waitlisted; cancel a "going" → a waitlister is promoted.
- ML tests: `pytest`.

**What's next:** Phase 12 — Marriage Attitudes Lab.

---

## Phase 10 — Family Mode & Couple Mode ✅

**Built**
- Migration `0012`: **Family Mode (F7)** consent flow — `family_invites`
  (+ `create_family_invite()` / `redeem_family_invite()` RPCs), `family_suggestions`
  (+ `is_guardian_of()`), with RLS so a guardian can *suggest* but never see chats.
- **Web**:
  - `/family` — member invites a guardian by code, lists guardians (revoke anytime),
    and acts on suggestions (Like via `register_like` / dismiss); guardian redeems a
    code and suggests from the member's candidates via `/api/family/candidates`
    (service-role, participant-checked — public fields only).
  - `/couple` (**F16**) — mark "We're together" (`matches.is_couple`), monthly
    check-ins (`couple_checkins`), a **mood/communication trend chart** (Recharts,
    validated colourblind-safe palette, single axis, legend), premarital resources.
  - Added Recharts; nav wired; **build passes (21 routes).**

**How to run / test**
- Apply `0012`. On `/family`, generate a code in one account, redeem it in another
  → suggest a profile → it appears for the member to Like.
- On `/couple`, mark a mutual match as together → add check-ins → trend chart fills.

**Notes:** guardians structurally can't read chats (messages RLS admits only match
participants); consent is the member generating the invite code.

**What's next:** Phase 11 — Community meetups.

---

## Phase 9 — Signature AI features ✅

**Built**
- **ML**:
  - `simulator.py` (**F1** Future Together Simulator) — friction points, strengths,
    and 3 discussion questions computed **deterministically** from both users'
    Blueprint + financial + conflict (never fabricates agreement); LLM adds a
    "realistic month" narrative with a template fallback; clearly framed as "a
    conversation starter, not a prediction". `POST /simulate-future`.
  - `parents.py` (**F8**) — respectful talking points EN/HI by topic
    (later timeline, inter-caste, inter-faith, childfree, LGBTQ+), with a
    safety-first note for the LGBTQ+ topic; LLM + fallback. `POST /talk-to-parents`.
  - **5 new tests** (44 total passing); both endpoints smoke-tested.
- **Web**:
  - **Future Together** panel in chat (post-match only); `/api/simulate-future`
    verifies the requester is a participant, then reads *both* users' private
    answers via the service role.
  - `/tools/talk-to-parents` page (topic + language + context) via `/api/talk-to-parents`.
  - **Financial + conflict compatibility bars** (F4/F12) surfaced on match cards.
  - Nav wired; **build passes (18 routes).**

**How to run / test**
- `uvicorn main:app` in `services/ml` (set `LLM_PROVIDER` for richer output).
- Mutual match → open the chat → tap the ✨ for Future Together.
- `/tools/talk-to-parents` from Account. ML tests: `pytest`.

**What's next:** Phase 10 — Family Mode & Couple Mode.

---

## Phase 8 — Trust & safety ✅

**Built** (classical-ML cores runnable/tested; heavy models optional + lazy):
- **ML**:
  - `dowry.py` (F3) — synthetic EN+Hinglish dataset → TF-IDF(char n-grams) +
    LogisticRegression; keyword fallback with an anti-dowry negation guard.
  - `moderation.py` — scam regex rules + toxicity (Detoxify if installed, else
    lexicon) + dowry → combined verdict; `POST /moderate/text`.
  - `fraud.py` (F13) — IsolationForest anomaly detector; `POST /fraud/score`.
  - `imagemod.py` / `faceverify.py` — NudeNet / DeepFace optional, graceful
    `available:false`; `POST /moderate/image`, `POST /verify/face`.
  - `train.py` now also trains dowry + fraud → `models/`.
  - **10 new tests** (39 total). Trained: dowry F1=1.00 (synthetic), fake-profile
    ROC-AUC 0.999.
  - `notebooks/02_safety_evaluation.ipynb` — **executed**; dowry P/R/F1 + confusion,
    fraud ROC-AUC 0.99 + score distributions.
- **Web**:
  - `/api/chat/send` routes messages **through moderation** before insert; flagged
    messages are stored flagged and enqueued (service-role) for admin review.
  - Chat shows the recipient a **private warning** with a **Dowry Prohibition Act,
    1961** info card (F3), plus **Report** and **Block**.
  - `/admin/moderation` queue (role-gated) with dismiss / action / escalate.
  - Verified badge display on the profile.
  - Server-only admin Supabase client; **build passes (15 routes).**

**How to run / test**
- `python services/ml/train.py` (trains dowry + fraud too); `pytest`.
- Send a dowry/scam message in chat → recipient sees the warning; it appears in
  `/admin/moderation` (set your `role` to `admin` in Supabase).

**Notes:** dowry/fraud datasets are synthetic, so metrics are optimistic (honest
caveat in the notebook); IndicBERT/MuRIL fine-tune and real NudeNet/DeepFace are
drop-in upgrades.

**What's next:** Phase 9 — Signature AI features.

---

## Phase 7 — Chat & conversation features ✅

**Built**
- Migration `0011`: Realtime enabled on `messages`/`conversations`; `user_metrics`
  table (private **responsiveness score**, owner-only RLS); AFTER-insert trigger
  that folds reply latency into an EMA responsiveness (F10); BEFORE-insert trigger
  enforcing **≤5 open conversations** (F9).
- **ML**: `conversation.py` — guided-stage prompt generator (Light→Values→Future,
  with a "36 Questions" subset in Values), LLM + deterministic fallback;
  `POST /conversation/prompts`. **4 new tests** (30 total passing).
- **Web**:
  - `/chats` conversation list (last message, stage badge, 5-open-chats notice).
  - `/chats/[id]` realtime room (Supabase Realtime subscription on messages +
    conversation updates), message composer.
  - Guided **stage stepper** (F11) with one-tap "Suggest a prompt" (AI, via proxy).
  - **Polite closure** (F10): one-tap respectful goodbye templates that post a
    final message and close the conversation.
  - `/api/conversation/prompts` proxy (auth-gated, local fallback); nav wired from
    matches/account/profile and the "It's a match!" banner.
  - **Build passes (13 routes incl. API).**

**How to run / test**
- Apply `0011` (Realtime + triggers). `uvicorn main:app` in `services/ml`.
- Two accounts that mutually like → a chat opens; messages appear in realtime.
- ML tests: `pytest`.

**What's next:** Phase 8 — Trust & safety.

---

## Phase 6 — Matching engine v2 (ML) ✅

**Built** (all pure modules unit-tested; trained + evaluated on the seed data):
- `reciprocal.py` — reciprocal like-model (scikit-learn LogisticRegression on
  pair features); `reciprocal_score = harmonic_mean(P(A→B), P(B→A))`. Trained
  ROC-AUC ≈ 0.66; interpretable coefficients (popularity, blueprint, interests…).
- `cf.py` — collaborative filtering: LightFM if installed, else TruncatedSVD
  matrix-factorisation fallback (runs without the C extension).
- `fairness.py` — MMR diversity + exposure re-ranking + **Gini**.
- `gale_shapley.py` — stable matching + blocking-pair / stability check.
- `evaluation.py` — Precision@K, Recall@K, NDCG@K, reciprocal hit rate.
- `train.py` — trains reciprocal + CF from seed data → `services/ml/models/`
  (gitignored, reproducible).
- `matching.py` upgraded to a **hybrid** (compat 0.50 + reciprocal 0.35 + CF 0.15,
  renormalised to available signals) with fairness re-ranking; falls back to v1
  if models are absent.
- **10 new tests** (26 total passing).
- `notebooks/01_matching_evaluation.ipynb` — **executed end-to-end**. Held-out
  (no-leakage) eval: hybrid best NDCG@5 (0.602) vs random 0.494; **exposure Gini
  0.356 → 0.111** after fairness re-rank; **Gale–Shapley stable (0 blocking pairs)**.
  *Re-run 2026-12-06 on current models:* NDCG@5 random 0.506 / hybrid 0.568 /
  reciprocal-only 0.576; exposure Gini 0.404 → 0.103 — these are the figures in the report.

**How to run / test**
- `pip install -r services/ml/requirements-train.txt`
- `python services/ml/train.py` (writes models); `pytest`
- `jupyter notebook notebooks/01_matching_evaluation.ipynb`

**Notes**
- Serving path uses hybrid + fairness top-5; Gale–Shapley is implemented and
  demonstrated in the notebook (wiring it into a live cron batch is a small step).
- CF is weak alone on sparse *simulated* interactions (expected); it contributes
  more within the hybrid and would help more on denser real data.

**What's next:** Phase 7 — Chat & conversation features.

---

## Phase 5 — Matching engine v1 ✅

**Built**
- Migration `0010`: `match_candidates()` (hard filters **in SQL** — mutual
  gender/orientation, reciprocal age, timeline F5, kids F6, blocks, already-acted
  — plus **pgvector** cosine ordering; SECURITY DEFINER to apply reciprocal
  private-preference filters); `register_like()` / `register_pass()` with mutual
  detection that creates the match + conversation.
- **ML**:
  - `scoring.py` — weighted compatibility (blueprint, values, personality,
    interests, financial, conflict style, + optional semantic bio similarity),
    component breakdown, F2 blueprint comparison, F18 explanation.
    **Never uses religion/caste/skin tone.**
  - `embeddings.py` — sentence-transformers (384-dim) with deterministic hashing
    fallback so matching runs offline.
  - `matching.py` + `db.py` — daily top-5 pipeline, persists `daily_suggestions`,
    `backfill_embeddings`.
  - Endpoints: `/score`, `/explain`, `/embed`, `/daily-matches`, `/embed/backfill`.
  - **6 new tests** (16 total passing); `/score` + `/embed` smoke-tested.
- **Web**:
  - `/matches` (Today's Matches): explainable cards with % match, F18 reason,
    F2 blueprint ✅/⚠️ comparison, interests, no-dowry badge.
  - Like/pass via `register_like`/`register_pass` RPC; **"It's a match!"** on mutual.
  - "quality over endless swiping" empty state; graceful ML-offline notice.
  - Nav wired from `/account` and `/profile`. **Build passes (11 routes).**

**How to run / test**
- Apply `0010`. Seed + load users (Phase 4). `uvicorn main:app` in `services/ml`.
- Embed once: `curl -XPOST localhost:8000/embed/backfill -d '{}'`.
- Sign in → `/matches` → like/pass → mutual creates a match.
- ML tests: `pytest`.

**What's next:** Phase 6 — Matching engine v2 (reciprocal model, LightFM,
fairness re-ranking, Gale–Shapley, evaluation notebooks).

---

## Phase 4 — Seed data ✅

**Built** — new `services/ml/seed/` package (own `requirements-seed.txt`, not in the ML image):
- `generate.py` — synthetic user generator (Faker `en_IN` + templates): genders,
  orientations, Indian cities/tiers, blueprints, questionnaires, bios. Deterministic.
- `compatibility.py` — hidden "true" compatibility (blueprint/values/interests/
  personality/age/timeline/intent). The ground truth, separate from the app's ranker.
- `interactions.py` — simulates likes/passes/replies from compatibility + latent
  popularity + noise over gender/orientation-valid candidate pools.
- `datasets.py` — OkCupid + Speed Dating loaders/normalizers (pure, testable).
- `supabase_loader.py` — loads a subset into Supabase via service role.
- `run.py` — CLI: `generate` / `load`.
- **7 new tests pass** (10 total in the ML suite).

**Generated (seed 42, 3000 users)** → `data/processed/` (gitignored, reproducible):
- 3,000 users, **LGBTQ+ 17.7%**, no-dowry pledge 54%.
- 118,640 interactions (29% like rate), 169 mutual matches, 94 replies.
- `seed_users.jsonl`, `seed_interactions.csv`, `seed_replies.csv`, `seed_summary.json`.

**How to run / test**
- `cd services/ml && pip install -r seed/requirements-seed.txt`
- `python -m seed.run generate --users 3000 --seed 42`
- `python -m seed.run load --limit 200` (needs `SUPABASE_URL` + service role)
- `pytest`

**What's next:** Phase 5 — Matching engine v1.

---

## Phase 3 — Profiles & onboarding ✅

**Built**
- Migration `0009_storage.sql`: private `photos` bucket + owner-only storage RLS.
- **ML**: provider-agnostic `llm.py` (Gemini / Groq / Ollama) with an offline
  template **fallback**; `POST /profile/assist` (F17) + `GET /llm/status`;
  `httpx` added; **3 unit tests pass**; endpoint smoke-tested via TestClient.
- **Web**:
  - Declarative profile schema (`lib/profile.ts`) + native form controls
    (choice/multi chips, scale, toggle, tag input) — no extra Radix deps.
  - **7-step onboarding wizard** (Identity → Basics → Photos → About you →
    Conflict style → Life Blueprint → Privacy), saving each section via
    RLS-protected upserts; loads existing answers so it doubles as the editor;
    sets `onboarding_completed`.
  - 18+ validated client-side (DB trigger is the backstop).
  - Photo uploader (max 6, 5 MB, primary, delete) to Supabase Storage with
    signed URLs.
  - AI bio helper (`/api/profile/assist` proxy, auth-gated, local fallback if
    ML is down) — suggestion only, never auto-posts.
  - `/profile` view page; `/account` links to onboarding/profile.
  - **Production build passes** (9 routes).

**How to run / test**
- Apply `0009` (and `0001`–`0008` if not yet). Create the `photos` bucket.
- `npm run dev`, `uvicorn main:app` in `services/ml`.
- Sign in → `/onboarding` → walk the 7 steps (try "Improve my bio with AI") →
  lands on `/profile`.
- ML tests: `cd services/ml && pytest`.

**What's next:** Phase 4 — Seed data.

---

## Phase 2 — Database & Auth ✅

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
