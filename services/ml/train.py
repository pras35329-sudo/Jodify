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
import dowry
import fraud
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
                "kids": u.get("kids"),
                "marriage_timeline": u.get("marriage_timeline"),
                "relationship_intent": u.get("relationship_intent"),
                "bio": u.get("bio", ""),
                "bio_embedding": None,
            }
    return users


def _attach_embeddings(users: Dict[str, dict], data: Path) -> str:
    """Embed every training bio so `bio_semantic` is a real, learned feature.

    Without this the feature is a constant 0.5 during training, its coefficient
    is meaningless, and at inference (where real embeddings exist) it would
    push scores in an arbitrary direction. Cached to seed_embeddings.json.
    """
    import embeddings as emb

    cache = data / "seed_embeddings.json"
    backend = emb.backend()
    if cache.exists():
        stored = json.loads(cache.read_text(encoding="utf-8"))
        if stored.get("model") == backend and len(stored.get("vectors", {})) == len(users):
            for uid, vec in stored["vectors"].items():
                if uid in users:
                    users[uid]["bio_embedding"] = vec
            return backend
    ids = list(users)
    texts = [emb.profile_text(users[i]) for i in ids]
    vectors, model = emb.embed_texts(texts)
    for uid, vec in zip(ids, vectors):
        users[uid]["bio_embedding"] = [round(x, 5) for x in vec]
    cache.write_text(
        json.dumps({"model": model, "vectors": {u: users[u]["bio_embedding"] for u in ids}}),
        encoding="utf-8",
    )
    return model


def _set_idf(users: Dict[str, dict]) -> None:
    """Interest IDF over the training population (same as production)."""
    import scoring

    df: Dict[str, int] = {}
    for u in users.values():
        for t in set(u.get("interests") or []):
            df[t] = df.get(t, 0) + 1
    scoring.set_interest_idf(df, len(users))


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
    _set_idf(users)
    print(f"Embedding backend: {_attach_embeddings(users, data)}")
    print(f"Loaded {len(users)} users, {len(interactions)} interactions, "
          f"{len(replies)//2} mutual replies.")

    # --- Reciprocal model ---
    from sklearn.metrics import roc_auc_score
    from sklearn.model_selection import train_test_split

    X, y = rec.build_training_set(users, interactions)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = rec.ReciprocalModel().fit(Xtr, ytr)
    probs = model.clf.predict_proba(Xte)[:, 1]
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

    # --- Anti-dowry classifier (F3) ---
    from sklearn.metrics import precision_recall_fscore_support

    dtexts, dlabels = dowry.build_dataset()
    dXtr, dXte, dytr, dyte = train_test_split(
        dtexts, dlabels, test_size=0.25, random_state=42, stratify=dlabels)
    dmodel = dowry.DowryClassifier().fit(dXtr, dytr)
    dpred = dmodel.pipeline.predict(dXte)
    p, r, f1, _ = precision_recall_fscore_support(dyte, dpred, average="binary", zero_division=0)
    dmodel.save(str(out / "dowry.joblib"))
    print(f"Dowry keyword-classifier (legacy, same-template split = OPTIMISTIC): F1={f1:.3f} (n={len(dtexts)}); honest numbers below")

    # --- Safe-conversation NLP: dowry / scam / toxic / safe (Phase 16) ---
    import json as _json

    import safety_nlp

    ev = safety_nlp.evaluate()
    (out / "safety_nlp_eval.json").write_text(_json.dumps(ev, indent=1, default=str), encoding="utf-8")
    safety_nlp.train_and_save(str(out / "safety_nlp.joblib"))
    print(f"Safety NLP (dataset n={ev['dataset']['n']}, {ev['dataset']['templates']} templates):")
    for name in ev["grouped_cv"]:
        print(f"  {name:10s} grouped-CV macro-F1 {ev['grouped_cv'][name]['macro_f1_mean']:.3f}"
              f" ± {ev['grouped_cv'][name]['macro_f1_sd']:.3f} | challenge macro-F1 {ev['challenge'][name]['macro_f1']:.3f}")

    # --- Four Horsemen tone model (Phase 15B) ---
    import coach

    tx, tl = coach.build_dataset()
    coach.ToneModel().fit(tx, tl).save(str(out / "tone.joblib"))

    # --- Fake-profile detector (F13) ---
    rows, _ids = fraud.seed_feature_rows(users, interactions)
    fmodel = fraud.FraudModel().fit(rows)
    fmodel.save(str(out / "fraud.joblib"))
    fakes = fraud.make_synthetic_fakes(300)
    scores = ([fmodel.score(x)["anomaly_score"] for x in rows]
              + [fmodel.score(x)["anomaly_score"] for x in fakes])
    labels = [0] * len(rows) + [1] * len(fakes)
    print(f"Fake-profile detector: ROC-AUC vs synthetic fakes = {roc_auc_score(labels, scores):.3f}")

    print(f"Saved models to {out}")


if __name__ == "__main__":
    main()
