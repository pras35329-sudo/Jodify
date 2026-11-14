"""Loaders/normalizers for the public datasets (CLAUDE §2, §8).

- OkCupid Profiles (Kaggle): bio / embedding experiments.
- Columbia Speed Dating (Kaggle): reciprocal "likes" model training.

Download the CSVs manually into data/raw/ (they are gitignored). The normalize_*
functions are pure (operate on a DataFrame) so they can be unit-tested without
the real files. Do not scrape any site that forbids it.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

# --- OkCupid ---------------------------------------------------------------
_OKC_ESSAYS = [f"essay{i}" for i in range(10)]


def normalize_okcupid(df: pd.DataFrame) -> pd.DataFrame:
    """Map OkCupid columns to Jodify-ish fields. Tolerant to missing columns."""
    out = pd.DataFrame()
    if "age" in df:
        out["age"] = pd.to_numeric(df["age"], errors="coerce")
    if "sex" in df:
        out["gender"] = df["sex"].map({"m": "man", "f": "woman"}).fillna("self_describe")
    if "orientation" in df:
        out["orientation"] = df["orientation"]
    if "location" in df:
        out["city"] = df["location"].astype(str).str.split(",").str[0].str.strip()
    for col in ("diet", "education", "job", "religion", "height"):
        if col in df:
            out[col] = df[col]

    essays = [c for c in _OKC_ESSAYS if c in df.columns]
    if essays:
        joined = (
            df[essays]
            .fillna("")
            .agg(" ".join, axis=1)
            .str.replace(r"<[^>]+>", " ", regex=True)       # strip HTML
            .str.replace(r"\s+", " ", regex=True)
            .str.strip()
        )
        out["bio"] = joined
    return out


def load_okcupid(path: str | Path) -> pd.DataFrame:
    return normalize_okcupid(pd.read_csv(path))


# --- Speed Dating ----------------------------------------------------------
# Columns we care about for the reciprocal model. 'dec' = this person's yes/no,
# 'dec_o' = partner's, 'match' = mutual, plus the 6 rating dimensions.
_SD_KEEP = [
    "iid", "pid", "gender", "age", "age_o", "match", "dec", "dec_o", "like",
    "attr", "sinc", "intel", "fun", "amb", "shar", "int_corr", "samerace",
]


def normalize_speed_dating(df: pd.DataFrame) -> pd.DataFrame:
    """Select the training-relevant Speed Dating columns that are present."""
    cols = [c for c in _SD_KEEP if c in df.columns]
    out = df[cols].copy()
    for c in ("match", "dec", "dec_o"):
        if c in out:
            out[c] = pd.to_numeric(out[c], errors="coerce").fillna(0).astype(int)
    return out


def load_speed_dating(path: str | Path) -> pd.DataFrame:
    # The Kaggle file is latin-1 encoded.
    return normalize_speed_dating(pd.read_csv(path, encoding="latin-1"))
