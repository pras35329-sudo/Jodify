"""Fetch official state-level NFHS indicators from the DHS Program API.

Run:  python observatory_fetch.py           → writes data/nfhs_states.csv

Source: The DHS Program STATcompiler / API (ICF), which publishes India's
National Family Health Survey (NFHS-3 2005-06, NFHS-4 2015-16, NFHS-5 2019-21)
indicators by state. Values are copied verbatim from the API — nothing is
estimated or interpolated here. Missing indicators stay blank.

Citation: ICF, 2012–2026. The DHS Program STATcompiler. Funded by USAID.
http://www.statcompiler.com  ·  API: https://api.dhsprogram.com
"""

from __future__ import annotations

import csv
import os
import sys
from typing import Dict, Tuple

import httpx

API = "https://api.dhsprogram.com/rest/dhs/data"
SURVEYS = {"IA2006DHS": "NFHS-3", "IA2015DHS": "NFHS-4", "IA2020DHS": "NFHS-5"}

# column name → (DHS indicator id, description)
INDICATORS: Dict[str, Tuple[str, str]] = {
    "median_age_marriage_women": ("MA_AAFM_W_M2B", "Median age at first marriage, women 25-49"),
    "median_age_marriage_men": ("MA_AAFM_M_M2B", "Median age at first marriage, men 25-49"),
    "married_by_18_pct": ("MA_MBAY_W_B18", "Women 20-24 first married by exact age 18 (%)"),
    "women_secondary_plus_pct": ("ED_EDUC_W_SEH", "Women with secondary or higher education (%)"),
    "women_bank_account_pct": ("CO_MOBB_W_BNK", "Women who have a bank account (%)"),
    "women_internet_pct": ("CO_INUS_W_EVU", "Women who ever used the internet (%)"),
    "married_women_employed_pct": ("EM_EMPM_W_EMP", "Married women employed in last 12 months (%)"),
    "total_fertility_rate": ("FE_FRTR_W_TFR", "Total fertility rate 15-49"),
}

OUT = os.path.join(os.path.dirname(__file__), "data", "nfhs_states.csv")


def fetch() -> Dict[Tuple[str, str], Dict[str, float]]:
    ids = ",".join(i for i, _ in INDICATORS.values())
    rows: Dict[Tuple[str, str], Dict[str, float]] = {}
    by_id = {i: col for col, (i, _) in INDICATORS.items()}
    for breakdown in ("subnational", "national"):
        page = 1
        while True:
            r = httpx.get(
                API,
                params={
                    "countryIds": "IA",
                    "surveyIds": ",".join(SURVEYS),
                    "indicatorIds": ids,
                    "breakdown": breakdown,
                    "returnFields": "SurveyId,IndicatorId,CharacteristicLabel,CharacteristicCategory,Value,IsPreferred",
                    "perpage": 5000,
                    "page": page,
                    "f": "json",
                },
                timeout=120,
            )
            r.raise_for_status()
            d = r.json()
            for x in d.get("Data", []):
                if breakdown == "subnational" and x.get("CharacteristicCategory") not in ("Region", "State"):
                    continue
                if not x.get("IsPreferred", 1):
                    continue
                region = "India" if breakdown == "national" else x["CharacteristicLabel"].strip()
                region = region.replace("..", "").strip()
                key = (region, SURVEYS[x["SurveyId"]])
                rows.setdefault(key, {})[by_id[x["IndicatorId"]]] = x["Value"]
            if page >= int(d.get("TotalPages", 1)):
                break
            page += 1
    return rows


def main() -> None:
    rows = fetch()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    cols = list(INDICATORS)
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["state", "round"] + cols)
        for (state, rnd), vals in sorted(rows.items(), key=lambda kv: (kv[0][0] != "India", kv[0][0], kv[0][1])):
            w.writerow([state, rnd] + [vals.get(c, "") for c in cols])
    states = {s for s, _ in rows if s != "India"}
    print(f"wrote {OUT}: {len(rows)} rows, {len(states)} states/regions")


if __name__ == "__main__":
    sys.exit(main())
