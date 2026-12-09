# Jodify — Viva notes (every algorithm in plain language)

A cheat-sheet for explaining each algorithm: **what it does, why this choice
(all free), how it works, and the honest caveats.** Numbers are from the runs on
the synthetic seed data (3,000 users, ~118k interactions, 400 survey responses).

---

## 1. Profile embeddings
- **What:** turn a profile's bio + interests + values into a 384-number vector so
  we can measure "semantic" similarity.
- **How:** `sentence-transformers` (`all-MiniLM-L6-v2`) → stored in Postgres
  `pgvector(384)`; similarity = cosine distance (`<=>`). A deterministic hashing
  fallback keeps it running with no heavy install.
- **Why:** free, small, runs on CPU; pgvector does nearest-neighbour search in SQL.
- **Caveat:** the fallback isn't semantic — install the real model for the demo.

## 2. Hard filters (candidate generation) — `match_candidates()` in SQL
- **What:** cut the pool to people you *could* match with before any ML.
- **How:** one SQL function (SECURITY DEFINER so it can read both sides' private
  preferences) applies: **mutual** gender/orientation, reciprocal age range,
  timeline (never pair "marriage-urgent" with "just exploring"), kids
  dealbreaker, blocks, and "not already acted on"; then orders by pgvector cosine.
- **Why:** filtering in SQL is fast and uses the index; keeps ML focused on ranking.

## 3. Compatibility score (content model)
- **What:** a 0–1 score for a pair from structured answers.
- **How:** weighted sum of Blueprint alignment, values/interests overlap (Jaccard),
  Big-Five similarity, financial fit, conflict-style fit, and semantic bio
  similarity. If embeddings are missing, that term drops and the rest renormalise.
- **Fairness:** religion, caste and skin tone are **never** inputs.

## 4. Reciprocal "likes" model — `reciprocal.py`
- **What:** predict P(A likes B), then combine both directions.
- **How:** a **Logistic Regression** on pairwise features (the compatibility
  components + age gap + same-city + the target's popularity). The two-way score is
  the **harmonic mean** of P(A→B) and P(B→A): `2pq/(p+q)`.
- **Why harmonic mean:** it collapses toward 0 if either side is unlikely — so we
  only surface *mutually* promising matches, not one-sided crushes.
- **Why Logistic Regression:** free, fast, and the coefficients are readable
  (popularity and Blueprint alignment dominated). Trained ROC-AUC ≈ 0.66 on noisy
  simulated data — modest, as expected.

## 5. Collaborative filtering — `cf.py`
- **What:** "people who liked who you liked…" — taste from behaviour, not answers.
- **How:** matrix factorisation. LightFM (WARP) if installed; otherwise a
  **TruncatedSVD** on the like matrix gives latent user/item vectors; score = dot.
- **Caveat:** weak alone on sparse *simulated* likes; it contributes inside the
  hybrid and would help more with denser real data.

## 6. Hybrid ranking
- **What:** the final relevance = `0.50·compatibility + 0.35·reciprocal + 0.15·CF`
  (renormalised to whatever signals are available).
- **Evidence (notebook re-run 2026-12-06, 2,684 test users):** NDCG@5 random 0.506,
  CF-only 0.508, content-only 0.538, **reciprocal-only 0.576**, hybrid 0.568.
  The reciprocal model alone is marginally best on simulated data; we keep the hybrid
  because its compatibility part is explainable and CF should help with real, denser likes.
  Reciprocal hit@5 is 0.003 for every method (only 169 mutual matches) — needs real data.

## 7. Fairness re-ranking — `fairness.py`
- **MMR (diversity):** greedily pick items that are relevant *and* different from
  what's already picked (`λ·relevance − (1−λ)·similarity`), so you don't see five
  near-identical profiles.
- **Exposure fairness:** divide relevance by `1 + strength·(times already shown)`
  so popular profiles don't crowd out the long tail.
- **Gini coefficient:** 0 = everyone seen equally, 1 = all exposure on a few. In
  the notebook, re-ranking cut exposure Gini **0.404 → 0.103** (re-run 2026-12-06).

## 8. Gale–Shapley stable matching — `gale_shapley.py`
- **What:** form the daily batch so there are **no blocking pairs** (no two people
  who'd both rather be with each other than their assigned match).
- **How:** deferred acceptance — proposers propose down their list; acceptors hold
  the best offer so far. `is_stable()` verifies zero blocking pairs (checked in the
  notebook).
- **Why:** classic, provably stable, and explainable.

## 9. Explainable match cards (F18)
- **What:** every match shows *why*.
- **How:** we rank the contributing factors (shared city/interests, aligned
  Blueprint fields, temperament, conflict fit) and phrase them in one sentence.
  SHAP on the reciprocal model + an LLM for nicer wording are the upgrade path; the
  deterministic version always works.

## 10. Anti-dowry classifier (F3) — `dowry.py`
- **What:** flag dowry/gift demands in chat (English + Hinglish).
- **How:** **TF-IDF character n-grams** (`char_wb`, 2–5) + Logistic Regression.
  Char n-grams catch Hinglish spelling variants ("dahej", "dahejj") without a
  transformer. A keyword rule is the always-on fallback, with a **negation guard**
  so "I support a no-dowry wedding" is *not* flagged.
- **Numbers:** F1 = 1.0 on the **synthetic** set (cleanly separable — optimistic).
  Real data + an IndicBERT/MuRIL fine-tune is the honest next step.

## 11. Scam & toxicity
- **Scam:** transparent regex rules (money/UPI/crypto/gift-card/off-platform);
  two signals together score higher.
- **Toxicity:** Detoxify if installed, else a small lexicon. Flagged messages warn
  the recipient (with the Dowry Prohibition Act, 1961 info for dowry) and go to the
  admin queue.

## 12. Fake-profile detection (F13) — `fraud.py`
- **What:** score how anomalous a profile+behaviour is.
- **How:** **IsolationForest** (unsupervised) on simple features: profile
  completeness + behavioural ratios (e.g. likes *everyone*, no reciprocity).
- **Numbers:** ROC-AUC ≈ 0.999 vs synthetic fakes (extreme by construction).

## 13. Interest clustering + event recs (F14) — `clustering.py`, `events_reco.py`
- **What:** group users by taste; recommend meetups.
- **How:** **KMeans** on multi-hot interest vectors, k chosen by **silhouette**.
  Events are ranked by city match + shared interests with attendees + the share of
  attendees in your cluster.

## 14. Persona clustering (F7 research) — `research.py`
- **What:** cluster survey responses into hesitancy personas.
- **How:** KMeans on 11 dimension-scores; **k via elbow + silhouette** (picked
  k=7); each cluster is labelled by its dominant dimensions and mapped to the
  Jodify features that address it (e.g. *Financially not ready* → F4/F5).
- **Honesty check:** on synthetic data with known personas, **Adjusted Rand Index
  ≈ 0.83** — clustering recovers the latent structure well.

## 15. Topic modelling (F7 research)
- **What:** top themes in a free-text corpus about marriage attitudes.
- **How:** BERTopic if installed, else **LDA** (CountVectorizer + Latent Dirichlet
  Allocation). LDA produced coherent topics (finance, family/career, freedom,
  burnout) on a synthetic corpus.

## 16. Future Together Simulator (F1) — `simulator.py`
- **What:** an honest preview of life together.
- **How:** friction points, strengths, and 3 discussion questions are computed
  **deterministically** from both people's Blueprint + financial + conflict answers
  (so it never invents agreement); an LLM adds a narrative "month", with a template
  fallback. Labelled "a conversation starter, not a prediction."

## 17. Responsiveness & conversation limits
- **Responsiveness (F10):** a DB trigger turns each reply's latency into a 0–1
  score and keeps an exponential moving average — private, used in ranking only.
- **5-open-chats (F9):** a DB trigger blocks opening a 6th active conversation.

## 18. Provider-agnostic LLM wrapper — `llm.py`
- One `generate()` switches between **Gemini / Groq / Ollama** by `LLM_PROVIDER`.
  Every LLM feature has a deterministic fallback, so the app works fully offline.
- **v3:** if the primary provider fails, it automatically tries the next free
  provider. Lesson learned: free tiers *retire models* (`llama-3.1-8b-instant`,
  `gemini-1.5-flash`) — every AI feature had been silently serving templates.
  "Reasoning" models also spend hidden tokens, so we give the answer headroom.

---

# Phase 14 — Matching v3 (what changed, and the research behind it)

## 19. Life Blueprint v3 — per-field compatibility, not exact match
- **Before:** two answers were either equal (aligned) or not (mismatch). So
  "Flexible" clashed with everything, and a career clash counted the same as a
  surname difference.
- **Now:** each question has a small compatibility table (e.g. *both work* ×
  *one at home* = 0.0, *both work* × *flexible* = 0.8) and an **importance**
  weight (career 1.0 … surname 0.3). Score = importance-weighted average.
- **Hard clash penalty:** a near-zero answer on an important question multiplies
  the score by 0.85 — the spec's "heavy mismatches lower the score".
- **Bug fixed — point of view:** "caring for parents" is answered from *your*
  side. A: "mostly my side" + B: "mostly their side" both mean A's parents →
  **agreement**; both saying "my side" is the real conflict. Exact-matching had
  this exactly backwards.
- The card shows three states: ✓ aligned · ≈ compatible · ! worth discussing.

## 20. Conflict style — Gottman's typology
- Gottman's longitudinal study of 73 couples over four years found **three
  stable types** — validating, volatile and conflict-avoiding — and two unstable
  ones (hostile, hostile-detached). Stability came from partners *sharing* a
  style; trouble came from mismatched engagement.
- So same-style pairs score high, and the worst pair is **volatile × avoidant**
  (the "demand–withdraw" pattern: one pushes, the other retreats).
- **Honest caveat:** our questionnaire's "volatile" answers ("snap back", "dig
  in") include escalation, and we can't measure the high warmth that keeps
  Gottman's volatile couples stable — so volatile × volatile is scored *moderate*
  (0.6), not high.

## 21. Personality — why its weight dropped
- Dyrenforth et al. (2010, *JPSP*; three national samples of married couples):
  couple **similarity** explained **< 0.5%** of relationship satisfaction, versus
  ~6% for your own traits. So similarity now weighs 0.06 (was 0.13).
- **Ethical choice:** partners' agreeableness / emotional stability *do* predict
  satisfaction (1–3%), but ranking people *down* for anxiety would penalise users
  with mental-health challenges — one of the hesitancy causes we exist to address.
  We deliberately don't use it.

## 22. Interests (IDF) and life goals
- **IDF weighting** (from information retrieval): idf(t) = ln((N+1)/(df+1)) + 1.
  Sharing a rare interest ("bouldering") counts more than a common one ("music").
  Explanations also mention the rarest shared interests first.
- **Life goals** (new, 14%): soft agreement on marriage timeline (ordinal
  distance), kids (want × childfree = 0) and intent. Hard filters only remove the
  extremes; this ranks the in-between.

## 23. Daily batch — exposure-constrained deferred acceptance (ECDA)
- **The congestion problem:** if everyone sees their own top-5, a few popular
  people appear in hundreds of batches and get more likes than they can answer
  (wasted), while others are barely seen (Tomita et al.; Kumari et al.).
- **Method** (simplified from Sekiya et al., 2026, arXiv 2602.19689 — their
  Theorem 2 form): score every directed pair by match probability
  **δ(u,v) = P(u likes v) · P(v likes u)**, sort descending, and show v to u only
  while u has a free slot (5/day) **and** v's daily budget of *expected likes*
  (Σ P(u likes v) over everyone shown v ≤ 2.5) isn't used up. A fill pass makes
  sure nobody gets an empty day.
- **Why it handles LGBTQ+ users:** pairs are *directed*, so no bipartite
  "men vs women" split is needed — classic Gale–Shapley assumes two sides.
- **Results on our live data (165 people, 2,019 pairs):**

  | metric | one-sided top-5 | ECDA |
  |---|---|---|
  | likes inequality (Gini) | 0.306 | **0.195** |
  | effective matches (congestion-discounted) | 75.2 | **76.6** |
  | raw expected matches | 117.7 | 114.3 |

  Same pattern as the paper: slightly fewer *raw* predicted matches, but likes
  spread far more fairly and more of them can actually be answered. "Effective"
  uses the paper's discount δ* = ((1 − e^(−μ)) / μ) · δ for a person expecting μ matches.
- **Honest differences from the paper:** integral (show / don't show) instead of
  fractional assignment; no login-probability term; extra fill pass; the paper
  does not claim stability, so Gale–Shapley (§8) remains our stability check.
- Hitsch, Hortaçsu & Ariely (2010, *AER*) found Gale–Shapley-style stable
  matching predicts real online-dating outcomes well — the basis for using
  deferred acceptance at all.

## 24. Observed reciprocity, CF and responsiveness
- If someone **already liked you**, P(they like you) = 1 — observed beats predicted.
  They're also never cut off by the 40-candidate fan-out.
- CF is used only when the model knows both people (unknown ids scored a constant
  0.5 for everyone, which only flattened the ranking); it retrains nightly on live likes.
- Private responsiveness (F10) nudges relevance by ±5% once someone has ≥3 replies.

## 25. A note on evaluation honesty
- The synthetic "ground truth" (`seed/compatibility.py`) that simulates likes was
  written with the *old* exact-match assumptions, so testing a scorer against it
  is partly circular. The reciprocal model's AUC stayed ≈ 0.65 (was ≈ 0.66).
  Synthetic data validates the **pipeline**; validating the **psychology** needs
  real interaction data — the user-study template exists for that.

## 27. Survey statistics (Phase 16) — how we answer "why"
- **Cronbach's α** = k/(k−1)·(1 − Σ item variances / total variance): do a dimension's
  items move together? ≥ 0.70 good; 2-item scales also report inter-item r.
- **KMO & Bartlett:** is there enough shared variance for factor analysis? (KMO ≥ 0.60,
  Bartlett p < .05). **EFA (varimax):** do our 11 dimensions really separate?
- **Mann–Whitney / Kruskal–Wallis:** Likert answers are ordinal, so we compare ranks, not
  means; **Holm correction** because we run 11 tests at once; effect sizes (r, ε²).
- **Logistic regression (the core answer):** P(wants to marry within 3 years) on
  standardised barrier scores. An odds ratio of 0.5 means "1 SD more of this barrier
  halves the odds of intending to marry".
- **Quality filters:** attention check, < 45 s, straight-lining — standard survey hygiene.

## 28. Why the old F1 = 1.00 was wrong, and what we did instead
- The old dowry classifier was tested on sentences from the same templates it trained on
  → **template leakage** (memorising, not learning). Now: **GroupKFold by template** (test
  templates are never seen) + a **hand-written challenge set**. Honest result: ensemble
  macro-F1 0.75 (CV) / 0.90 (challenge); keyword rules collapse to 0.30 on real phrasing.
- **Ensemble:** average of TF-IDF+LR (good at Hinglish spellings) and MiniLM+LR (good at
  meaning). Chosen by CV, not by the challenge set (to avoid test-set selection bias).

## 29. SHAP (CLAUDE §5.2) — exact, not approximate
- For a linear model f(x) = β₀ + β·x, SHAP value φᵢ = βᵢ(xᵢ − E[xᵢ]) — exactly what
  `shap.LinearExplainer` computes; our test proves equality to 6 decimals. They sum to
  f(x) − E[f(x)], so every bit of the score is attributed. We average both directions
  (your interest + theirs) to explain the *mutual* prediction.
- SHAP caught a bug: "hard clashes" had a positive weight (synthetic-data artefact) — it
  was removed.

## 30. Observatory econometrics (population scale)
- **Cross-section OLS (robust SEs):** states with more educated women marry later.
- **First differences:** Δage on Δeducation — removes everything fixed about a state.
- **Two-way fixed effects:** age ~ education + state FE + round FE, clustered by state.
- **Numbers (35 states; composite J&K-Ladakh row excluded):** cross-section +1.40 yrs per
  SD of education (95% CI 1.02–1.79, p < .001, R² = 0.555, Spearman 0.81); first difference
  +0.059 yrs/pp (p = .073, n = 32); fixed effects +0.031 yrs/pp ≈ +0.3 yrs per 10 pp
  (p = .092, 92 obs.). Say it plainly: the strong designs point the same way but are
  **not significant at 5%**.
- **Caveat (ecological fallacy):** state patterns don't prove individual causes — hence
  the individual survey.

## 31. Readiness Lab causal methods
- **Naive difference** is biased: people with bigger barriers seek help more.
- **AIPW (doubly robust):** combines a propensity model and an outcome model; unbiased if
  *either* is right; 2-fold cross-fitting. **T-learner:** who benefits most.
- **Encouragement design:** we can't force feature use, but we can *randomly nudge*;
  CACE = ITT / (difference in take-up) (Wald estimator). Assumption: the nudge only
  matters through using the feature.
- Validated on simulated data with a known effect (−8): naive −10.55, AIPW −8.36,
  CACE −9.27.

## 32. Money Map — Monte Carlo
- 4,000 simulated futures, monthly: returns, raises, job-loss spells, emergencies,
  wedding inflation. "Ready" = wedding + emergency fund + home set-up. Output:
  P(ready by target), median/p10/p90 months, and **sensitivity levers** (re-simulate one
  change at a time). Dowry never modelled.

## 33. Aadhaar verification (Phase 17) — real cryptography, minimal data
- **What:** confirm a user is a real adult before they can chat or video-call,
  using Aadhaar's **offline Secure QR** — no online UIDAI call, no number stored.
- **How the QR is trusted:** every Aadhaar's QR is a big number → bytes → zlib →
  text fields split on `0xFF`, with a **256-byte RSA signature** at the end. UIDAI
  signs it, so we verify that signature (RSA-2048 / SHA-256) against UIDAI's public
  certificate with the `cryptography` library. Edit one byte and the signature
  fails — that's what makes a photo of a forged card useless. (Our test builds a
  payload with a throwaway key and proves valid→pass, tampered→fail.)
- **Auto-decision (no human in the happy path):** verified only if signature valid
  **and** age ≥ 18 **and** DOB matches the profile **and** name similarity ≥ 85
  (`rapidfuzz`, tolerant of word order / initials) **and** the live selfie matches
  the QR photo (DeepFace). Anything else → a specific rejection the user can retry.
- **Why it's privacy-respecting:** the document and the extracted details live for
  **24 hours** (admin-only), then an hourly job deletes them. The only thing kept is
  a **one-way HMAC fingerprint** of name+DOB+gender+last4 — it can't be reversed, but
  it's enough to stop one Aadhaar making two accounts and to block a banned person
  from returning. The Aadhaar *number* is never stored.
- **Legal basis:** the Aadhaar (Amendment) Act 2019 permits voluntary **offline**
  verification with consent; copies must mask the first 8 digits. We ask for the
  masked e-Aadhaar and show a consent screen. Honest caveat: the exact Secure-QR
  byte offsets must be confirmed on a real card before production.

## 34. Sanctions & "AI never bans alone" (Phase 17/18)
- A temporary ban (from the Phase 18 call guard, or an admin) sets
  `user_sanctions.status = 'active'` **and** Supabase's auth-level `ban_duration`, so
  the account can't be used and can't send messages (DB trigger). It stays until the
  **single admin** reviews it — no auto-expiry (the team's choice: safer for victims).
- **Only a human makes a ban permanent.** The AI can suspend; the admin either
  overturns (lifts the auth ban) or makes it permanent (also blocklisting the Aadhaar
  fingerprint). Every admin action writes an append-only `admin_audit_log` row. This
  is the responsible-AI story: automated detection, human final judgement.

## 35. Video-call AI safety guard (Phase 18) — `services/ml/guard/`
- **Why:** a video call is the one place our text moderation can't see. So a
  server-side guard joins every call as a hidden participant and watches the live
  streams. Calls are opt-in, need **both users verified** (Phase 17) and **both to
  consent** to monitoring, and simply won't connect if the guard can't run.
- **Three detectors, each a simple, explainable rule — no black box:**
  - **Nudity:** NudeNet labels body parts on a sampled frame (~1/sec). If an *exposed*
    intimate-part class scores high on **2 of the last 3** frames → end the call. (Two
    frames, not one, so a one-frame glitch doesn't punish anyone.)
  - **Obscene gesture:** MediaPipe gives 21 hand landmarks. We check geometry
    (`gestures.py`): a finger is "extended" if its tip is farther from the wrist than its
    middle knuckle. A middle finger = middle extended while index/ring/pinky are folded.
    Seen **3 times within 5 seconds** → end the call (gesture alone doesn't auto-ban —
    it can be accidental).
  - **Abusive speech:** audio → text, then `speech_safety.classify` — a Hinglish/Marathi
    **word list** (word-boundary regex, so "class" never matches a slur substring) plus
    an **IndicBERT/MuRIL abusive-language model**, optionally confirmed by the LLM. A
    *severe* slur ends the call; a milder one warns first, then ends on repeat.
- **Decision engine** (`guard/decision.py`) is a tiny state machine per participant
  (sliding windows via `deque`), unit-tested in isolation (19 tests) so we never needed
  a live call to prove the rules are right.
- **Evidence, minimised:** on a violation the guard keeps only the **last 30 seconds**
  (a rolling buffer), uploads it to a private `call-evidence` bucket, and raises a
  **temporary** suspension — exactly the Phase 17 sanction model: AI suspends, the admin
  decides permanent. See [§34](#34-sanctions--ai-never-bans-alone-phase-1718).
- **Honesty for viva:** LiveKit/MediaPipe/NudeNet need a live media server, which this
  dev box doesn't have, so the SDK wiring is written with **lazy imports** and the
  *algorithms* (gesture geometry, wordlist, decision rules) are what we unit-test.

## 26. Security model (Phase 14A) in one paragraph
- Postgres Row Level Security is the real gatekeeper. Your own `profiles` row is
  readable only by you; everyone else is read through the `profile_cards` view,
  which shows safe fields only for people you have a reason to see. Photos are
  private files signed server-side *after* the database says you may see them
  (blur-until-match). Chat messages can only be written by the moderated server
  route. Matches, verification badges and photo flags can't be changed by users
  directly — only through checked functions and triggers.

---

### Evaluation vocabulary (one line each)
- **Precision@K / Recall@K:** of the top-K, how many were liked / of all liked, how
  many surfaced.
- **NDCG@K:** rank-aware quality — rewards putting liked profiles higher.
- **Reciprocal hit rate:** share of the top-K that became a mutual match.
- **ROC-AUC:** probability the model ranks a real positive above a real negative.
- **Silhouette / Adjusted Rand Index:** cluster tightness / agreement with known labels.
- **Gini:** inequality of exposure across profiles.
