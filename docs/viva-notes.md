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
- **Evidence:** on held-out data the hybrid had the best NDCG@5 (0.602 vs random
  0.494); each signal beat random, CF was weakest alone.

## 7. Fairness re-ranking — `fairness.py`
- **MMR (diversity):** greedily pick items that are relevant *and* different from
  what's already picked (`λ·relevance − (1−λ)·similarity`), so you don't see five
  near-identical profiles.
- **Exposure fairness:** divide relevance by `1 + strength·(times already shown)`
  so popular profiles don't crowd out the long tail.
- **Gini coefficient:** 0 = everyone seen equally, 1 = all exposure on a few. In
  the notebook, re-ranking cut exposure Gini **0.356 → 0.111**.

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
