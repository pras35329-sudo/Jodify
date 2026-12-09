# Jodify — Research Study Protocol

How to collect the data that answers the project's title, and how it is analysed.
Everything below is built into the app; this document is what you follow (and what
you cite in the report's *Methodology* chapter).

## Research questions

| RQ | Question | Data | Analysis (automatic, `/research`) |
|---|---|---|---|
| RQ1 | Which barriers do young Indians report most strongly? | Survey | Means, SD, % agreeing per dimension |
| RQ2 | Is the questionnaire reliable; are the barriers distinct? | Survey | Cronbach's α, KMO, Bartlett, EFA (varimax) |
| RQ3 | Do barriers differ by gender / city tier? | Survey | Mann–Whitney U, Kruskal–Wallis, Holm correction, effect sizes |
| RQ4 | **Which barriers predict lower intention to marry?** | Survey | Logistic regression → odds ratios + 95% CI |
| RQ5 | Does Jodify help? | User study + Readiness | Wilcoxon signed-rank (AI vs random; before vs after), SUS |
| — | Population context | NFHS-3/4/5 (official) | OLS, first differences, two-way fixed effects (`/observatory`) |

## Study 1 — Marriage Attitudes Survey (anonymous)

- **Link:** `https://<your-site>/survey` — no account; one-tap WhatsApp share on the thank-you page.
- **Participants:** adults 18+, any gender/orientation, any marital intention (including
  people who do *not* want to marry — they are an important group, not noise).
- **Target:** **n ≥ 150 valid** responses (≈ 10 per predictor for the 11-predictor logistic
  regression; the dashboard shows progress). 200+ lets you split by gender reliably.
- **Recruitment:** college WhatsApp groups, class groups, hostel groups, LinkedIn,
  family/friends. Ask each person to share once (snowball). Note this in *Limitations*:
  the sample is a convenience sample of mostly urban, educated, young respondents.
- **Instrument:** 20 Likert items (11 dimensions), 1 attention check, outcome item
  "I would like to be married within the next 3 years" (1–5), want-to-marry (yes/maybe/no/
  already married), and demographics (age group, gender, city tier, relationship status,
  education, work). Version `2.0`.
- **Consent & privacy:** consent screen; 18+ confirmation; no name/email/phone/IP stored;
  not linked to any account; reported only as group statistics.
- **Quality filters (pre-registered):** excluded if attention check failed, completed in
  < 45 s, every item identical (straight-lining), or incomplete. Counts are reported.
- **Synthetic data:** the 400 seeded rows are flagged `is_synthetic = true` and are
  **never** included in real results (enforced by a database trigger on submissions).

## Study 2 — Blind matching evaluation + usability (in-app)

- **Who:** 20–30 testers who complete onboarding (classmates are fine).
- **Procedure:** open `/study` → 6 text-only profiles (3 from Jodify's ranker, 3 random
  from the same eligible pool, shuffled; the participant doesn't know which) → rate
  interest 1–5 → the 10-item System Usability Scale → optional feedback. ~4 minutes.
- **Why no photos:** removes attractiveness as a confound, so the test measures the
  *matching logic*, not looks.
- **Hypothesis H1:** mean rating for AI picks > random picks (Wilcoxon signed-rank,
  two-sided α = .05; effect size r = Z/√N).
- **Usability:** SUS score, graded on the Sauro–Lewis curve (68 = average).

## Study 3 — Readiness before / after (longitudinal)

- Testers take the Readiness check-in (`/readiness`) on day 1 and again after ~2 weeks of
  using the app. The Readiness Index uses **removable barriers only** (career-first,
  independence and childfree are personal priorities, not problems).
- **H2:** readiness increases (paired Wilcoxon). Feature usage is logged
  (`feature_events`), so with enough users the AIPW / encouragement-design estimators in
  `readiness.py` can estimate *which* feature helped (validated on simulated data with a
  known effect — see `/research` → RQ5).

## Reporting checklist

- Report *n submitted → n valid* with exclusion reasons.
- Report α per dimension (2-item scales: also inter-item r), KMO, Bartlett, factors.
- Report every test with statistic, p (Holm-adjusted where applicable) and effect size.
- Report odds ratios with 95% CIs, not just p-values.
- State limitations: convenience sample, self-report, cross-sectional survey, short
  longitudinal window, synthetic data used only for pipeline validation.
