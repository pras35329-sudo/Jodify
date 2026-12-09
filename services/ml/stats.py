"""Hesitation study statistics (Phase 16) — answers the project's title with data.

Research questions
  RQ1  Which barriers do young Indians report most strongly?      (descriptives)
  RQ2  Is the questionnaire reliable and are the barriers distinct? (α, KMO, EFA)
  RQ3  Do barriers differ by gender and city tier?                 (non-parametric tests)
  RQ4  Which barriers predict LOWER intention to marry?           (logistic regression)
  RQ5  Does using Jodify help?  (blind ranker-vs-random study, SUS, readiness pre/post)

Methods are the standard ones a social-science examiner expects:
  * Cronbach's α (Cronbach 1951) — internal consistency; ≥ .70 acceptable.
  * KMO (Kaiser 1974) ≥ .60 and Bartlett's sphericity test p < .05 before EFA.
  * Exploratory factor analysis with varimax rotation; factors by Kaiser (λ > 1).
  * Likert data are ordinal → Mann–Whitney U / Kruskal–Wallis, effect sizes
    (rank-biserial r, ε²), Holm correction for many tests.
  * Logistic regression on standardised barrier scores → odds ratios + 95% CI.
  * SUS (Brooke 1996): 68 ≈ average usability (Sauro & Lewis).
  * Wilcoxon signed-rank for paired designs, effect size r = Z/√N.

Data quality filters (applied before any analysis): consent, every item
answered, attention check passed, ≥ 45 s completion, not "straight-lined".
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence, Tuple

from research import QUESTIONS

DIMS = sorted({q["dim"] for q in QUESTIONS})
ITEMS_BY_DIM: Dict[str, List[str]] = {}
for _q in QUESTIONS:
    ITEMS_BY_DIM.setdefault(_q["dim"], []).append(_q["id"])
ITEM_IDS = [q["id"] for q in QUESTIONS]
REMOVABLE = ["finance", "family_pressure", "gender_roles", "fear_divorce", "mental_health",
             "app_fatigue", "safety", "exclusion"]
MIN_SECONDS = 45
MIN_N_INFERENCE = 30


def _np():
    import numpy as np

    return np


# --- 0. Cleaning ------------------------------------------------------------
def clean(responses: List[dict]) -> Tuple[List[dict], Dict[str, int]]:
    """Keep only trustworthy responses; report how many were dropped and why."""
    kept, dropped = [], {"no_consent": 0, "incomplete": 0, "attention": 0, "too_fast": 0, "straight_lined": 0}
    for r in responses:
        a = r.get("answers") or {}
        meta = r.get("meta") or {}
        if not r.get("consent", True):
            dropped["no_consent"] += 1
            continue
        vals = [a.get(i) for i in ITEM_IDS]
        if any(not isinstance(v, (int, float)) for v in vals):
            dropped["incomplete"] += 1
            continue
        if meta.get("attention_ok") is False:
            dropped["attention"] += 1
            continue
        if meta.get("duration_ms") is not None and meta["duration_ms"] < MIN_SECONDS * 1000:
            dropped["too_fast"] += 1
            continue
        if len(set(vals)) == 1:
            dropped["straight_lined"] += 1
            continue
        kept.append(r)
    return kept, dropped


def item_matrix(responses: List[dict]):
    np = _np()
    return np.array([[float(r["answers"][i]) for i in ITEM_IDS] for r in responses])


def dim_scores(responses: List[dict]) -> Dict[str, List[float]]:
    out: Dict[str, List[float]] = {d: [] for d in DIMS}
    for r in responses:
        a = r["answers"]
        for d, ids in ITEMS_BY_DIM.items():
            out[d].append(sum(float(a[i]) for i in ids) / len(ids))
    return out


# --- 1. Descriptives (RQ1) -----------------------------------------------------
def descriptives(responses: List[dict]) -> List[Dict]:
    np = _np()
    scores = dim_scores(responses)
    X = item_matrix(responses)
    rows = []
    for d in DIMS:
        v = np.array(scores[d])
        idx = [ITEM_IDS.index(i) for i in ITEMS_BY_DIM[d]]
        agree = float((X[:, idx] >= 4).mean()) if len(v) else 0.0
        rows.append({"dimension": d, "mean": round(float(v.mean()), 2), "sd": round(float(v.std(ddof=1)), 2) if len(v) > 1 else None,
                     "pct_agree": round(100 * agree, 1), "removable": d in REMOVABLE})
    return sorted(rows, key=lambda r: -r["mean"])


# --- 2. Reliability & structure (RQ2) ---------------------------------------
def cronbach_alpha(items) -> Optional[float]:
    """α = k/(k−1) · (1 − Σ var(item) / var(total))."""
    np = _np()
    X = np.asarray(items, float)
    if X.ndim != 2 or X.shape[1] < 2 or X.shape[0] < 3:
        return None
    k = X.shape[1]
    total_var = X.sum(axis=1).var(ddof=1)
    if total_var == 0:
        return None
    return float(k / (k - 1) * (1 - X.var(axis=0, ddof=1).sum() / total_var))


def reliability(responses: List[dict]) -> Dict:
    np = _np()
    X = item_matrix(responses)
    per_dim = []
    for d in DIMS:
        idx = [ITEM_IDS.index(i) for i in ITEMS_BY_DIM[d]]
        if len(idx) < 2:
            per_dim.append({"dimension": d, "items": 1, "alpha": None, "note": "single item — α not defined"})
            continue
        a = cronbach_alpha(X[:, idx])
        r = float(np.corrcoef(X[:, idx[0]], X[:, idx[1]])[0, 1]) if len(idx) == 2 else None
        per_dim.append({"dimension": d, "items": len(idx), "alpha": None if a is None else round(a, 3),
                        "inter_item_r": None if r is None or math.isnan(r) else round(r, 3)})
    rem_idx = [ITEM_IDS.index(i) for d in REMOVABLE for i in ITEMS_BY_DIM[d]]
    overall = cronbach_alpha(X[:, rem_idx])
    return {"overall_barrier_scale_alpha": None if overall is None else round(overall, 3), "per_dimension": per_dim}


def kmo_bartlett(X) -> Dict:
    """Sampling adequacy (KMO) and Bartlett's test of sphericity."""
    np = _np()
    from scipy import stats as st

    X = np.asarray(X, float)
    n, p = X.shape
    R = np.corrcoef(X, rowvar=False)
    R = np.nan_to_num(R)
    det = max(np.linalg.det(R), 1e-300)
    chi2 = -(n - 1 - (2 * p + 5) / 6) * math.log(det)
    df = p * (p - 1) / 2
    pval = float(st.chi2.sf(chi2, df))
    inv = np.linalg.pinv(R)
    partial = -inv / np.sqrt(np.outer(np.diag(inv), np.diag(inv)))
    off = ~np.eye(p, dtype=bool)
    r2, q2 = (R[off] ** 2).sum(), (partial[off] ** 2).sum()
    kmo = float(r2 / (r2 + q2)) if (r2 + q2) else 0.0
    return {"kmo": round(kmo, 3), "bartlett_chi2": round(chi2, 1), "bartlett_df": int(df), "bartlett_p": pval}


def efa(responses: List[dict], max_factors: int = 8) -> Dict:
    """Exploratory factor analysis (varimax). Reports which items load together
    and whether paired items from the same dimension land on the same factor."""
    np = _np()
    from sklearn.decomposition import FactorAnalysis

    X = item_matrix(responses)
    Z = (X - X.mean(0)) / np.where(X.std(0) == 0, 1, X.std(0))
    eig = np.sort(np.linalg.eigvalsh(np.corrcoef(Z, rowvar=False)))[::-1]
    k = int(max(1, min(max_factors, (eig > 1).sum())))
    fa = FactorAnalysis(n_components=k, rotation="varimax", random_state=0).fit(Z)
    L = fa.components_.T  # items × factors
    assign = {ITEM_IDS[i]: int(np.argmax(np.abs(L[i]))) for i in range(len(ITEM_IDS))}
    paired = [d for d, ids in ITEMS_BY_DIM.items() if len(ids) == 2]
    together = [d for d in paired if assign[ITEMS_BY_DIM[d][0]] == assign[ITEMS_BY_DIM[d][1]]]
    return {
        "n_factors": k,
        "eigenvalues": [round(float(e), 2) for e in eig[:10]],
        "variance_explained_pct": round(float(eig[:k].sum() / eig.sum() * 100), 1),
        "loadings": {ITEM_IDS[i]: [round(float(x), 2) for x in L[i]] for i in range(len(ITEM_IDS))},
        "item_factor": assign,
        "paired_items_same_factor": f"{len(together)}/{len(paired)}",
        **kmo_bartlett(X),
    }


# --- 3. Group differences (RQ3) ----------------------------------------------
def holm(pvals: Sequence[float]) -> List[float]:
    """Holm–Bonferroni adjusted p-values (controls family-wise error)."""
    m = len(pvals)
    order = sorted(range(m), key=lambda i: pvals[i])
    adj = [0.0] * m
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (m - rank) * pvals[i]))
        adj[i] = running
    return adj


def group_differences(responses: List[dict]) -> Dict:
    np = _np()
    from scipy import stats as st

    scores = dim_scores(responses)
    out: Dict = {"gender": [], "city_tier": []}

    gender = [r.get("gender") for r in responses]
    w = [i for i, g in enumerate(gender) if g == "woman"]
    m = [i for i, g in enumerate(gender) if g == "man"]
    if len(w) >= 5 and len(m) >= 5:
        rows = []
        for d in DIMS:
            v = np.array(scores[d])
            U, p = st.mannwhitneyu(v[w], v[m], alternative="two-sided")
            rows.append({"dimension": d, "women_mean": round(float(v[w].mean()), 2), "men_mean": round(float(v[m].mean()), 2),
                         "U": float(U), "p": float(p), "effect_r": round(float(2 * U / (len(w) * len(m)) - 1), 3)})
        for r, pa in zip(rows, holm([r["p"] for r in rows])):
            r["p_holm"] = round(pa, 4)
            r["p"] = round(r["p"], 4)
            r["significant"] = pa < 0.05
        out["gender"] = rows
        out["gender_n"] = {"women": len(w), "men": len(m)}

    tiers = sorted({r.get("city_tier") for r in responses if r.get("city_tier")})
    groups = {t: [i for i, r in enumerate(responses) if r.get("city_tier") == t] for t in tiers}
    groups = {t: g for t, g in groups.items() if len(g) >= 5}
    if len(groups) >= 2:
        rows = []
        n = sum(len(g) for g in groups.values())
        for d in DIMS:
            v = np.array(scores[d])
            H, p = st.kruskal(*[v[g] for g in groups.values()])
            rows.append({"dimension": d, "H": round(float(H), 2), "p": float(p),
                         "epsilon_sq": round(float(H / ((n ** 2 - 1) / (n + 1))), 3),
                         "means": {t: round(float(v[g].mean()), 2) for t, g in groups.items()}})
        for r, pa in zip(rows, holm([r["p"] for r in rows])):
            r["p_holm"] = round(pa, 4)
            r["p"] = round(r["p"], 4)
            r["significant"] = pa < 0.05
        out["city_tier"] = rows
    return out


# --- 4. What predicts intention to marry? (RQ4) ------------------------------
def intention_model(responses: List[dict]) -> Dict:
    """Logistic regression: P(intends to marry within 3 years) ~ barriers.

    Outcome: intent_3y ≥ 4 ("agree"). Predictors: the 11 barrier/priority
    scores, standardised, so each odds ratio is "per 1 SD more of this barrier".
    OR < 1 → that barrier lowers marriage intention.
    """
    np = _np()
    rows = [r for r in responses if isinstance((r.get("outcome") or {}).get("intent_3y"), (int, float))]
    if len(rows) < MIN_N_INFERENCE:
        return {"n": len(rows), "underpowered": True, "note": f"needs ≥ {MIN_N_INFERENCE} responses with the intention item"}
    scores = dim_scores(rows)
    X = np.column_stack([scores[d] for d in DIMS])
    Xs = (X - X.mean(0)) / np.where(X.std(0) == 0, 1, X.std(0))
    y = np.array([1 if r["outcome"]["intent_3y"] >= 4 else 0 for r in rows])
    if y.min() == y.max():
        return {"n": len(rows), "underpowered": True, "note": "everyone gave the same intention answer"}

    spearman = []
    from scipy import stats as st

    intent = np.array([float(r["outcome"]["intent_3y"]) for r in rows])
    for j, d in enumerate(DIMS):
        rho, p = st.spearmanr(X[:, j], intent)
        spearman.append({"dimension": d, "rho": round(float(rho), 3), "p": round(float(p), 4)})

    try:
        import statsmodels.api as sm

        res = sm.Logit(y, sm.add_constant(Xs)).fit(disp=0, method="lbfgs", maxiter=500)
        params, ci, pv = res.params[1:], res.conf_int()[1:], res.pvalues[1:]
        coefs = [{"dimension": d, "odds_ratio": round(float(np.exp(b)), 3),
                  "ci95": [round(float(np.exp(lo)), 3), round(float(np.exp(hi)), 3)],
                  "p": round(float(p), 4)}
                 for d, b, (lo, hi), p in zip(DIMS, params, ci, pv)]
        fit = {"pseudo_r2": round(float(res.prsquared), 3), "method": "statsmodels Logit"}
    except Exception:
        from sklearn.linear_model import LogisticRegression

        clf = LogisticRegression(max_iter=2000).fit(Xs, y)
        coefs = [{"dimension": d, "odds_ratio": round(float(np.exp(b)), 3), "ci95": None, "p": None}
                 for d, b in zip(DIMS, clf.coef_[0])]
        fit = {"pseudo_r2": None, "method": "sklearn (no p-values)"}

    coefs.sort(key=lambda c: c["odds_ratio"])
    return {"n": len(rows), "positive_rate": round(float(y.mean()), 3), "coefficients": coefs,
            "spearman_with_intent": sorted(spearman, key=lambda s: s["rho"]), **fit, "underpowered": False}


# --- 5. Study analyses (RQ5) ---------------------------------------------------
def sus_score(answers: Dict[str, int]) -> Optional[float]:
    """System Usability Scale: odd items (score−1), even items (5−score), ×2.5 → 0–100."""
    vals = [answers.get(f"q{i}") for i in range(1, 11)]
    if any(not isinstance(v, (int, float)) for v in vals):
        return None
    total = sum((v - 1) if i % 2 == 0 else (5 - v) for i, v in enumerate(vals))
    return round(total * 2.5, 1)


def sus_grade(score: float) -> str:
    """Sauro–Lewis curved grading (68 ≈ 50th percentile)."""
    for cut, g in ((84.1, "A+"), (80.8, "A"), (78.9, "A−"), (77.2, "B+"), (74.1, "B"), (72.6, "B−"),
                   (71.1, "C+"), (65.0, "C"), (62.7, "C−"), (51.7, "D")):
        if score >= cut:
            return g
    return "F"


def paired_wilcoxon(a: Sequence[float], b: Sequence[float]) -> Dict:
    """Paired comparison (e.g. model vs random rating, or before vs after)."""
    np = _np()
    from scipy import stats as st

    a, b = np.asarray(a, float), np.asarray(b, float)
    diff = a - b
    n = int((diff != 0).sum())
    if len(a) < 6 or n < 5:
        return {"n": int(len(a)), "underpowered": True, "mean_diff": round(float(diff.mean()), 3) if len(a) else None}
    W, p = st.wilcoxon(a, b, zero_method="wilcox", alternative="two-sided")
    z = st.norm.isf(p / 2)
    return {"n": int(len(a)), "mean_a": round(float(a.mean()), 3), "mean_b": round(float(b.mean()), 3),
            "mean_diff": round(float(diff.mean()), 3), "W": float(W), "p": round(float(p), 4),
            "effect_r": round(float(z / math.sqrt(n)), 3), "pct_a_better": round(float((diff > 0).mean() * 100), 1),
            "underpowered": False}


def matching_study(responses: List[dict]) -> Dict:
    """Blind within-subject study: each participant rated profiles from our
    ranker and from a random eligible pool, without knowing which was which."""
    model, rand, sus = [], [], []
    for r in responses:
        rt = r.get("ratings") or []
        m = [x["rating"] for x in rt if x.get("arm") == "model"]
        z = [x["rating"] for x in rt if x.get("arm") == "random"]
        if m and z:
            model.append(sum(m) / len(m))
            rand.append(sum(z) / len(z))
        if r.get("sus_score") is not None:
            sus.append(float(r["sus_score"]))
    out = {"participants": len(model), "ranker_vs_random": paired_wilcoxon(model, rand)}
    if sus:
        mean = sum(sus) / len(sus)
        out["sus"] = {"n": len(sus), "mean": round(mean, 1), "grade": sus_grade(mean)}
    return out


def readiness_change(pairs: List[Tuple[float, float]]) -> Dict:
    """Readiness Index: first check-in vs latest (higher = more ready)."""
    if not pairs:
        return {"n": 0, "underpowered": True}
    first = [p[0] for p in pairs]
    last = [p[1] for p in pairs]
    return paired_wilcoxon(last, first)


# --- Full report ---------------------------------------------------------------
def survey_report(responses: List[dict]) -> Dict:
    clean_rows, dropped = clean(responses)
    n = len(clean_rows)
    report: Dict = {"n_submitted": len(responses), "n_valid": n, "dropped": dropped,
                    "inference_ready": n >= MIN_N_INFERENCE}
    if n == 0:
        return report
    demo = {}
    for key in ("gender", "age_group", "city_tier"):
        c: Dict[str, int] = {}
        for r in clean_rows:
            c[r.get(key) or "unspecified"] = c.get(r.get(key) or "unspecified", 0) + 1
        demo[key] = c
    report["sample"] = demo
    report["descriptives"] = descriptives(clean_rows)
    if n >= 3:
        report["reliability"] = reliability(clean_rows)
    if n >= MIN_N_INFERENCE:
        report["structure"] = efa(clean_rows)
        report["group_differences"] = group_differences(clean_rows)
    report["intention"] = intention_model(clean_rows)
    return report
