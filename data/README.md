# Data

```
data/
  raw/         # original datasets — GITIGNORED (size / licensing). Download manually.
  processed/   # cleaned/derived artifacts used by notebooks & the ML service
```

## Datasets (Phase 4+)

- **OkCupid Profiles** (Kaggle) — bio / embedding experiments.
- **Columbia Speed Dating** — reciprocal "likes" model training.

Do **not** scrape sites that forbid it. Place any text corpus for BERTopic
(Phase 12) in `data/raw/` as a CSV; it will not be committed.
