"""Readiness Lab (Phase 15A) — does Jodify actually reduce marriage hesitation?

Three parts:

1. MARRIAGE READINESS INDEX. Uses the same Likert items as the research survey
   (research.QUESTIONS). Ethical split, deliberately:
     * REMOVABLE BARRIERS — finance, family pressure, gender roles, fear of
       divorce, mental-health strain, app fatigue, safety, exclusion. Technology
       can help with these; the Readiness Index is computed ONLY from them.
     * PERSONAL PRIORITIES — career-first, independence, childfree. These are
       valid choices (CLAUDE §1: "staying single is valid"). They are shown as
       "what matters to you" and used to match like-minded people — never
       scored as problems to fix.

2. RECOMMENDATIONS. Each barrier maps to the features designed for it.

3. CAUSAL EVALUATION. Users take a check-in every ~2 weeks; for each interval we
   know whether they used a feature (treatment) and how their barrier score
   changed (outcome). Estimators, from simplest to most credible:
     * naive difference in means            — biased by self-selection
     * AIPW (doubly robust, 2-fold cross-fitted) — unbiased if EITHER the
       propensity model OR the outcome model is right (Robins et al. 1994;
       Chernozhukov et al. 2018)
     * T-learner CATE                       — who benefits most
     * Encouragement design (Wald / IV)     — users are RANDOMLY nudged to try
       a feature; nudge = instrument. Gives the intent-to-treat effect and the
       complier average causal effect (Angrist, Imbens & Rubin 1996; Spotify
       engineering 2023). Credible even with hidden confounding, provided the
       nudge affects hesitation only by getting people to use the feature.
   `simulate_panel` creates data with a KNOWN true effect and confounded
   self-selection, so tests can prove the estimators recover it.
"""

from __future__ import annotations

import hashlib
import math
from typing import Dict, List, Optional, Sequence, Tuple

from research import QUESTIONS

BARRIERS = [
    "finance",
    "family_pressure",
    "gender_roles",
    "fear_divorce",
    "mental_health",
    "app_fatigue",
    "safety",
    "exclusion",
]
PRIORITIES = ["career", "independence", "childfree"]

LABELS = {
    "finance": "Money & wedding costs",
    "family_pressure": "Family pressure",
    "gender_roles": "Unequal roles",
    "fear_divorce": "Fear of the wrong partner",
    "mental_health": "Feeling overwhelmed",
    "app_fatigue": "App burnout",
    "safety": "Safety",
    "exclusion": "Feeling excluded",
    "career": "Career first",
    "independence": "Independence",
    "childfree": "Kids — not for me / unsure",
}

# Short check-in = one item per dimension (repeated measures without fatigue).
SHORT_FORM = {}
for _q in QUESTIONS:
    SHORT_FORM.setdefault(_q["dim"], _q["id"])

# Barrier → features built for it (feature ids match the web app's routes).
RECOMMENDATIONS: Dict[str, List[Dict[str, str]]] = {
    "finance": [
        {"feature": "money_map", "title": "Money Map", "href": "/tools/money-map",
         "why": "See when you could comfortably marry — and which choices bring that date closer."},
        {"feature": "no_dowry", "title": "No-dowry pledge", "href": "/profile",
         "why": "Signal clearly that dowry isn't part of your plans."},
    ],
    "family_pressure": [
        {"feature": "family_mode", "title": "Family Mode", "href": "/family",
         "why": "Let family suggest people — you stay in control of who you like and talk to."},
        {"feature": "talk_to_parents", "title": "Talk to parents", "href": "/tools/talk-to-parents",
         "why": "Respectful talking points for a hard conversation, in English or Hindi."},
    ],
    "gender_roles": [
        {"feature": "future_simulator", "title": "Future Together simulator", "href": "/chats",
         "why": "Inside any chat: simulate a month of life together — chores, careers, in-laws — before deciding."},
        {"feature": "blueprint", "title": "Life Blueprint comparison", "href": "/matches",
         "why": "Every match shows where you agree on roles — and where to talk."},
    ],
    "fear_divorce": [
        {"feature": "future_simulator", "title": "Future Together simulator", "href": "/chats",
         "why": "With a match, simulate real situations — a disagreement, a festival with in-laws — to see how you'd handle them."},
        {"feature": "tone_coach", "title": "Soft start-up coach", "href": "/tools/soft-startup",
         "why": "Turn a complaint into a conversation — before you hit send."},
    ],
    "mental_health": [
        {"feature": "pace", "title": "Go at your own pace", "href": "/profile",
         "why": "Pause discovery anytime; there's no streak, no pressure."},
        {"feature": "support", "title": "Free support: Tele-MANAS 14416", "href": "/safety",
         "why": "Government mental-health helpline, 24×7, free."},
    ],
    "app_fatigue": [
        {"feature": "slow_matching", "title": "A few matches a day", "href": "/matches",
         "why": "No endless swiping — a small, explained set each day."},
        {"feature": "meetups", "title": "Meetups", "href": "/events",
         "why": "Meet people through shared interests, offline."},
    ],
    "safety": [
        {"feature": "verify", "title": "Get verified", "href": "/profile#verify",
         "why": "Verified people are more trustworthy — and so are you."},
        {"feature": "safety_centre", "title": "Safety Centre", "href": "/safety",
         "why": "Red flags, meeting tips and helplines."},
    ],
    "exclusion": [
        {"feature": "privacy", "title": "Discreet mode & privacy", "href": "/profile",
         "why": "Be seen only by people you choose; keep your identity private."},
        {"feature": "rights", "title": "LGBTQ+ rights guide", "href": "/rights",
         "why": "Practical legal options for life partners in India."},
    ],
}


# --- 1. Scoring --------------------------------------------------------------
def score(answers: Dict[str, int]) -> Dict:
    """Answers (item id → 1..5, agree = more hesitation) → scores 0..100.

    barrier/priority score = (mean − 1) / 4 × 100 per dimension.
    readiness = 100 − mean(barrier scores answered).
    """
    by_dim: Dict[str, List[int]] = {}
    for q in QUESTIONS:
        v = answers.get(q["id"])
        if isinstance(v, (int, float)) and 1 <= v <= 5:
            by_dim.setdefault(q["dim"], []).append(float(v))
    dims = {d: round((sum(vs) / len(vs) - 1) / 4 * 100, 1) for d, vs in by_dim.items()}
    barriers = {d: dims[d] for d in BARRIERS if d in dims}
    priorities = {d: dims[d] for d in PRIORITIES if d in dims}
    readiness = round(100 - sum(barriers.values()) / len(barriers), 1) if barriers else None
    top = sorted(barriers, key=lambda d: -barriers[d])
    return {
        "readiness": readiness,
        "barriers": barriers,
        "priorities": priorities,
        "top_barriers": [d for d in top if barriers[d] >= 50][:3],
    }


def recommend(scores: Dict, used_features: Sequence[str] = ()) -> List[Dict]:
    """Up to 4 suggestions for the person's biggest barriers, untried first."""
    out: List[Dict] = []
    used = set(used_features)
    for dim in scores.get("top_barriers") or []:
        recs = sorted(RECOMMENDATIONS.get(dim, []), key=lambda r: r["feature"] in used)
        for r in recs[:2]:
            out.append({**r, "barrier": dim, "barrier_label": LABELS[dim], "tried": r["feature"] in used})
    return out[:4]


def change(prev: Dict, curr: Dict) -> Dict[str, float]:
    """Per-barrier change between two check-ins (negative = hesitation dropped)."""
    pb, cb = prev.get("barriers") or {}, curr.get("barriers") or {}
    return {d: round(cb[d] - pb[d], 1) for d in cb if d in pb}


# --- 2. Encouragement experiment assignment ------------------------------------
def assign_arm(user_id: str, experiment_id: str) -> str:
    """Deterministic 50/50 randomisation: hash(user, experiment).

    Stable (a user always lands in the same arm), uncorrelated across
    experiments, and needs no stored state to reproduce.
    """
    h = int(hashlib.sha256(f"{experiment_id}:{user_id}".encode()).hexdigest()[:8], 16)
    return "nudge" if h % 2 == 0 else "control"


# --- 3. Causal estimators ----------------------------------------------------
def _np():
    import numpy as np

    return np


def naive_difference(y: Sequence[float], t: Sequence[int]) -> float:
    np = _np()
    y, t = np.asarray(y, float), np.asarray(t, int)
    return float(y[t == 1].mean() - y[t == 0].mean())


def aipw(y: Sequence[float], t: Sequence[int], X: Sequence[Sequence[float]], folds: int = 2, seed: int = 0) -> Dict:
    """Doubly-robust ATE with K-fold cross-fitting and influence-function CI.

    ψ_i = μ1(x) − μ0(x) + T(Y − μ1(x))/e(x) − (1−T)(Y − μ0(x))/(1 − e(x))
    ATE = mean(ψ),  SE = sd(ψ)/√n.  Propensities are clipped to [0.05, 0.95].
    """
    np = _np()
    from sklearn.linear_model import LogisticRegression, Ridge

    y, t, X = np.asarray(y, float), np.asarray(t, int), np.asarray(X, float)
    n = len(y)
    rng = np.random.default_rng(seed)
    fold = rng.integers(0, folds, n)
    psi = np.zeros(n)
    for k in range(folds):
        tr, te = fold != k, fold == k
        if te.sum() == 0:
            continue
        ps = LogisticRegression(max_iter=1000).fit(X[tr], t[tr])
        e = np.clip(ps.predict_proba(X[te])[:, 1], 0.05, 0.95)
        m1 = Ridge(alpha=1.0).fit(X[tr][t[tr] == 1], y[tr][t[tr] == 1])
        m0 = Ridge(alpha=1.0).fit(X[tr][t[tr] == 0], y[tr][t[tr] == 0])
        mu1, mu0 = m1.predict(X[te]), m0.predict(X[te])
        psi[te] = mu1 - mu0 + t[te] * (y[te] - mu1) / e - (1 - t[te]) * (y[te] - mu0) / (1 - e)
    ate = float(psi.mean())
    se = float(psi.std(ddof=1) / math.sqrt(n))
    return {"ate": ate, "se": se, "ci95": [ate - 1.96 * se, ate + 1.96 * se], "n": n}


def t_learner_cate(y: Sequence[float], t: Sequence[int], X: Sequence[Sequence[float]], groups: Sequence[str]) -> Dict[str, Dict]:
    """Heterogeneous effects: separate outcome models for users / non-users,
    CATE(x) = μ1(x) − μ0(x), averaged within each group label."""
    np = _np()
    from sklearn.ensemble import GradientBoostingRegressor

    y, t, X = np.asarray(y, float), np.asarray(t, int), np.asarray(X, float)
    m1 = GradientBoostingRegressor(random_state=0, max_depth=2, n_estimators=150).fit(X[t == 1], y[t == 1])
    m0 = GradientBoostingRegressor(random_state=0, max_depth=2, n_estimators=150).fit(X[t == 0], y[t == 0])
    cate = m1.predict(X) - m0.predict(X)
    out: Dict[str, Dict] = {}
    g = np.asarray(groups)
    for label in sorted(set(groups)):
        sel = g == label
        out[label] = {"cate": round(float(cate[sel].mean()), 2), "n": int(sel.sum())}
    return out


def encouragement(y: Sequence[float], d: Sequence[int], z: Sequence[int], n_boot: int = 500, seed: int = 0) -> Dict:
    """Wald estimator for a randomised encouragement (nudge) design.

    ITT          = E[Y | Z=1] − E[Y | Z=0]          (effect of being nudged)
    first stage  = E[D | Z=1] − E[D | Z=0]          (share of compliers)
    CACE         = ITT / first stage                (effect of USING the feature,
                                                     for people the nudge moves)
    Bootstrap percentile CIs. A weak first stage (< 0.05) is flagged.
    """
    np = _np()
    y, d, z = np.asarray(y, float), np.asarray(d, int), np.asarray(z, int)

    def est(idx):
        yy, dd, zz = y[idx], d[idx], z[idx]
        if zz.min() == zz.max():
            return math.nan, math.nan, math.nan
        itt = yy[zz == 1].mean() - yy[zz == 0].mean()
        fs = dd[zz == 1].mean() - dd[zz == 0].mean()
        return itt, fs, (itt / fs if abs(fs) > 1e-9 else math.nan)

    itt, fs, cace = est(np.arange(len(y)))
    rng = np.random.default_rng(seed)
    boots = np.array([est(rng.integers(0, len(y), len(y))) for _ in range(n_boot)])

    def ci(col):
        v = boots[:, col]
        v = v[np.isfinite(v)]
        return [float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5))] if len(v) else [math.nan, math.nan]

    return {
        "itt": float(itt), "itt_ci95": ci(0),
        "first_stage": float(fs), "first_stage_ci95": ci(1),
        "cace": float(cace), "cace_ci95": ci(2),
        "weak_instrument": bool(abs(fs) < 0.05),
        "n": int(len(y)),
    }


# --- 4. Synthetic panel with a known effect (for validation & demo) -----------
def simulate_panel(n: int = 2000, true_effect: float = -8.0, seed: int = 7) -> Dict[str, list]:
    """Each row = one check-in interval.

    * baseline barrier b ~ U(10, 90)
    * nudge Z ~ Bernoulli(0.5)  (randomised)
    * take-up D depends on Z AND on b (people with bigger barriers seek help) —
      i.e. confounded self-selection, so the naive estimate is biased
    * outcome Δ = −0.15·(b − 50) [regression to the mean] + true_effect·D + noise
    """
    np = _np()
    rng = np.random.default_rng(seed)
    b = rng.uniform(10, 90, n)
    days = rng.uniform(10, 30, n)
    z = rng.binomial(1, 0.5, n)
    logit = -1.6 + 1.3 * z + 0.035 * (b - 50)
    d = rng.binomial(1, 1 / (1 + np.exp(-logit)))
    y = -0.15 * (b - 50) + true_effect * d + rng.normal(0, 6, n)
    return {"y": y.tolist(), "d": d.tolist(), "z": z.tolist(),
            "X": np.column_stack([b, days]).tolist(), "baseline": b.tolist()}


def analyze(y, d, X, z=None, baseline=None) -> Dict:
    """Run every estimator on one feature × barrier dataset."""
    res: Dict = {"n": len(y), "treated": int(sum(d)), "naive": round(naive_difference(y, d), 2)}
    if sum(d) >= 5 and len(y) - sum(d) >= 5:
        a = aipw(y, d, X)
        res["aipw"] = {k: (round(v, 2) if isinstance(v, float) else [round(x, 2) for x in v] if isinstance(v, list) else v)
                       for k, v in a.items()}
        if baseline is not None:
            groups = ["high barrier" if b >= 60 else "medium barrier" if b >= 35 else "low barrier" for b in baseline]
            res["by_baseline"] = t_learner_cate(y, d, X, groups)
    if z is not None and len(set(z)) == 2:
        e = encouragement(y, d, z)
        res["encouragement"] = {k: (round(v, 3) if isinstance(v, float) else [round(x, 3) for x in v] if isinstance(v, list) else v)
                                for k, v in e.items()}
    return res
