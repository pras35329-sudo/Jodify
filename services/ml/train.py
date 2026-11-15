"""Train the reciprocal + collaborative-filtering models from seed data.

From services/ml:
  python train.py                      # uses data/processed + writes models/
  python train.py --data ../../data/processed --out models

Needs the training extras: pip install -r requirements-train.txt
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Dict, List, Tuple

import cf as cf_mod
import reciprocal as rec

DEFAULT_DATA = Path(__file__).resolve().parents[2] / "data" / "processed"
DEFAULT_OUT = Path(__file__).resolve().parent / "models"


def _load_users(path: Path) -> Dict[str, dict]:
    users: Dict[str, dict] = {}
    with (path / "seed_users.jsonl").open(encoding="utf-8") as f:
        for line in f:
            u = json.loads(line)
            # Keep only the fields scoring/reciprocal use.
            users[str(u["seed_id"])] = {
                "id": str(u["seed_id"]),
                "age": u.get("age"),
                "city": u.get("city"),
                "interests": u.get("interests", []),
                "values": u.get("values", []),
                "big5": u.get("big5", {}),
                "financial": u.get("financial", {}),
                "conflict": u.get("conflict", {}),
                "blueprint": u.get("blueprint", {}),
                "bio_embedding": None,
            }
    return users


def _load_interactions(path: Path) -> List[Tuple[str, str, str]]:
    rows = []
    with (path / "seed_interactions.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append((r["actor_seed_id"], r["target_seed_id"], r["type"]))
    return rows


def _load_replies(path: Path) -> List[Tuple[str, str]]:
    out = []
    p = path / "seed_replies.csv"
    if not p.exists():
        return out
    with p.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            a, b = r["a_seed_id"], r["b_seed_id"]
            out.append((a, b))
            out.append((b, a))  # both directions replied
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    args = ap.parse_args()

    data, out = Path(args.data), Path(args.out)
    users = _load_users(data)
    interactions = _load_interactions(data)
    replies = _load_replies(data)
    print(f"Loaded {len(users)} users, {len(interactions)} interactions, "
          f"{len(replies)//2} mutual replies.")

    # --- Reciprocal model ---
    from sklearn.metrics import roc_auc_score
    from sklearn.model_selection import train_test_split

    X, y = rec.build_training_set(users, interactions)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = rec.ReciprocalModel().fit(Xtr, ytr)
    probs = [model.clf.predict_proba([x])[0][1] for x in Xte]
    auc = roc_auc_score(yte, probs)
    model.save(str(out / "reciprocal.joblib"))
    print(f"Reciprocal model: test ROC-AUC = {auc:.3f}")
    print("Top coefficients (what drives a 'like'):")
    for name, w in sorted(model.coefficients().items(), key=lambda kv: -abs(kv[1])):
        print(f"  {name:18s} {w:+.3f}")

    # --- Collaborative filtering ---
    cfm = cf_mod.CFModel().fit(interactions, replies)
    cfm.save(str(out / "cf.joblib"))
    print(f"CF model backend: {cfm.backend}, users indexed: {len(cfm.user_index)}")
    print(f"Saved models to {out}")


if __name__ == "__main__":
    main()
