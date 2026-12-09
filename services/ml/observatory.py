"""Marriage Observatory (Phase 16) — the population-level "why".

Data: official NFHS-3/4/5 state indicators from the DHS Program API
(observatory_fetch.py → data/nfhs_states.csv). Nothing here is estimated by us.

Analyses (all OLS via statsmodels):
  1. National trend across three survey rounds.
  2. Cross-section (NFHS-5): median age at first marriage (women) ~ women's
     secondary education + bank-account access. Residuals show states that
     marry later / earlier than education alone predicts.
  3. First differences (NFHS-4 → NFHS-5): Δ marriage age ~ Δ education.
     Differencing removes every fixed state trait (culture, religion mix,
     geography) — a stronger design than a simple correlation.
  4. Two-way fixed effects panel (all rounds): age ~ education + state FE +
     round FE. Compares each state with itself over time and nets out
     nationwide shocks.
Interpretation caution: these are associations at state level (ecological);
they motivate, but do not prove, individual-level causes — which is why the
survey (stats.py) exists.
"""

from __future__ import annotations

import csv
import os
from typing import Dict, List, Optional

DATA = os.path.join(os.path.dirname(__file__), "data", "nfhs_states.csv")
NUMERIC = ["median_age_marriage_women", "median_age_marriage_men", "married_by_18_pct",
           "women_secondary_plus_pct", "women_bank_account_pct", "women_internet_pct",
           "married_women_employed_pct", "total_fertility_rate"]
ROUNDS = ["NFHS-3", "NFHS-4", "NFHS-5"]
SOURCE = "ICF. The DHS Program STATcompiler / API (NFHS-3 2005-06, NFHS-4 2015-16, NFHS-5 2019-21)."


# Rows the DHS API publishes for cross-round comparability (old state borders).
_COMPOSITES = {"jammu, kashmir & ladakh"}


def _is_composite(state: str) -> bool:
    s = state.lower().strip()
    return (" inc " in f" {s} " or "including" in s or "inc." in s or s.startswith("india")
            or s in _COMPOSITES)


def load() -> List[Dict]:
    rows = []
    with open(DATA, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            for k in NUMERIC:
                r[k] = float(r[k]) if r.get(k) not in (None, "") else None
            rows.append(r)
    return rows


def national_trend(rows: List[Dict]) -> List[Dict]:
    india = {r["round"]: r for r in rows if r["state"] == "India"}
    return [{"round": rd, **{k: india[rd][k] for k in NUMERIC}} for rd in ROUNDS if rd in india]


def _ols(y, X, names):
    import numpy as np
    import statsmodels.api as sm

    Xc = sm.add_constant(np.asarray(X, float))
    res = sm.OLS(np.asarray(y, float), Xc).fit(cov_type="HC1")  # robust SEs
    ci = res.conf_int()
    coefs = [{"term": n, "coef": round(float(res.params[i + 1]), 4),
              "ci95": [round(float(ci[i + 1][0]), 4), round(float(ci[i + 1][1]), 4)],
              "p": round(float(res.pvalues[i + 1]), 4)} for i, n in enumerate(names)]
    return res, coefs


def cross_section(rows: List[Dict], rnd: str = "NFHS-5") -> Dict:
    import numpy as np

    data = [r for r in rows if r["round"] == rnd and not _is_composite(r["state"])
            and r["median_age_marriage_women"] is not None and r["women_secondary_plus_pct"] is not None
            and r["women_bank_account_pct"] is not None]
    if len(data) < 10:
        return {"n": len(data), "note": "not enough states"}
    y = [r["median_age_marriage_women"] for r in data]
    raw = np.array([[r["women_secondary_plus_pct"], r["women_bank_account_pct"]] for r in data])
    X = (raw - raw.mean(0)) / raw.std(0)
    res, coefs = _ols(y, X, ["women_secondary_plus (per 1 SD)", "women_bank_account (per 1 SD)"])
    resid = res.resid
    ranked = sorted(zip([r["state"] for r in data], resid, y), key=lambda t: t[1])
    from scipy import stats as st

    rho, p = st.spearmanr([r["women_secondary_plus_pct"] for r in data], y)
    return {
        "n": len(data), "r2": round(float(res.rsquared), 3), "coefficients": coefs,
        "spearman_education_vs_age": {"rho": round(float(rho), 3), "p": round(float(p), 5)},
        "earlier_than_predicted": [{"state": s, "residual_years": round(float(e), 2), "median_age": a} for s, e, a in ranked[:5]],
        "later_than_predicted": [{"state": s, "residual_years": round(float(e), 2), "median_age": a} for s, e, a in ranked[-5:][::-1]],
    }


def first_difference(rows: List[Dict], a: str = "NFHS-4", b: str = "NFHS-5") -> Dict:
    by = {(r["state"], r["round"]): r for r in rows if not _is_composite(r["state"])}
    pairs = []
    for (state, rnd), rb in by.items():
        if rnd != b or (state, a) not in by:
            continue
        ra = by[(state, a)]
        if None in (ra["median_age_marriage_women"], rb["median_age_marriage_women"],
                    ra["women_secondary_plus_pct"], rb["women_secondary_plus_pct"]):
            continue
        pairs.append({"state": state,
                      "d_age": rb["median_age_marriage_women"] - ra["median_age_marriage_women"],
                      "d_edu": rb["women_secondary_plus_pct"] - ra["women_secondary_plus_pct"]})
    if len(pairs) < 8:
        return {"n": len(pairs), "note": "not enough matched states"}
    _, coefs = _ols([p["d_age"] for p in pairs], [[p["d_edu"]] for p in pairs], ["Δ women_secondary_plus (per +1 pp)"])
    return {"n": len(pairs), "from": a, "to": b, "coefficients": coefs,
            "mean_d_age": round(sum(p["d_age"] for p in pairs) / len(pairs), 3),
            "mean_d_edu": round(sum(p["d_edu"] for p in pairs) / len(pairs), 2)}


def panel_fixed_effects(rows: List[Dict]) -> Dict:
    """age_it = β·edu_it + α_state + γ_round + ε  (cluster-robust by state)."""
    import pandas as pd
    import statsmodels.formula.api as smf

    df = pd.DataFrame([r for r in rows if not _is_composite(r["state"])])
    df = df.dropna(subset=["median_age_marriage_women", "women_secondary_plus_pct"])
    counts = df.groupby("state")["round"].nunique()
    df = df[df["state"].isin(counts[counts >= 2].index)]
    if df["state"].nunique() < 8:
        return {"n_states": int(df["state"].nunique()), "note": "not enough repeated states"}
    m = smf.ols("median_age_marriage_women ~ women_secondary_plus_pct + C(state) + C(round)", data=df).fit(
        cov_type="cluster", cov_kwds={"groups": pd.factorize(df["state"])[0]})
    b = m.params["women_secondary_plus_pct"]
    lo, hi = m.conf_int().loc["women_secondary_plus_pct"]
    return {"n_obs": int(len(df)), "n_states": int(df["state"].nunique()),
            "education_coef": round(float(b), 4), "ci95": [round(float(lo), 4), round(float(hi), 4)],
            "p": round(float(m.pvalues["women_secondary_plus_pct"]), 5),
            "reading": f"Within a state, +10 pp women with secondary education ↔ {10 * b:+.2f} years median marriage age."}


def report() -> Dict:
    rows = load()
    states_nfhs5 = sorted(
        [{"state": r["state"], **{k: r[k] for k in ("median_age_marriage_women", "married_by_18_pct",
                                                      "women_secondary_plus_pct", "women_bank_account_pct",
                                                      "total_fertility_rate")}}
         for r in rows if r["round"] == "NFHS-5" and not _is_composite(r["state"]) and r["median_age_marriage_women"] is not None],
        key=lambda x: x["median_age_marriage_women"],
    )
    return {
        "source": SOURCE,
        "national": national_trend(rows),
        "states_nfhs5": states_nfhs5,
        "cross_section": cross_section(rows),
        "first_difference": first_difference(rows),
        "panel_fe": panel_fixed_effects(rows),
    }
