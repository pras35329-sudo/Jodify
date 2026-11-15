# Notebooks

Evaluation notebooks for the report/viva. They read the generated seed data in
`data/processed/` and import the ML modules from `services/ml/`.

## Setup

```bash
cd services/ml
pip install -r requirements-train.txt     # matplotlib, jupyter (+ optional lightfm/xgboost)
python -m seed.run generate --users 3000  # if data/processed is empty
cd ../../notebooks
jupyter notebook
```

## Index

- **01_matching_evaluation.ipynb** — Phase 6. Ranking quality vs baselines
  (random/filters, content, CF, reciprocal, hybrid) with Precision@5, NDCG@5 and
  reciprocal hit rate; exposure Gini before/after fairness re-ranking; a
  Gale–Shapley stable-matching check. Models are retrained in-notebook on a
  train split so the test interactions stay unseen (no leakage).

- **02_safety_evaluation.ipynb** — Phase 8. Anti-dowry classifier (F3)
  precision/recall/F1 + confusion matrix with English + Hinglish examples;
  fake-profile detector (F13) ROC-AUC + anomaly-score distribution. Datasets are
  synthetic, so the numbers are optimistic — they verify the pipeline is wired.

- **03_research_lab.ipynb** — Phase 12. Persona clustering (elbow + silhouette,
  KMeans → labelled personas + feature mapping, ARI vs latent personas) and topic
  modelling (LDA fallback / BERTopic). Survey is synthetic, so we can measure
  persona recovery.
