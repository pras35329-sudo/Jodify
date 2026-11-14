# Seed data (Phase 4)

Generates diverse, inclusive demo users + simulated interactions, and can load a
subset into Supabase.

## Install (separate from the ML service deps)

```bash
cd services/ml
pip install -r seed/requirements-seed.txt
```

## Generate (offline, deterministic)

```bash
python -m seed.run generate --users 3000 --seed 42
```

Writes to `data/processed/`:
- `seed_users.jsonl` — full profiles (identity, blueprint, questionnaires, bios)
- `seed_interactions.csv` — like/pass events (maps to the DB `interactions` table)
- `seed_replies.csv` — mutual replies (training signal, not stored in DB)
- `seed_summary.json` — counts, LGBTQ+ fraction, like rate, mutual matches

## Load into Supabase (needs service role)

```bash
export SUPABASE_URL=...            # Windows: $env:SUPABASE_URL="..."
export SUPABASE_SERVICE_ROLE_KEY=...
python -m seed.run load --limit 200
```

Creates demo auth users `seed+<id>@jodify.test`, fills their profile tables, and
loads interactions. Keep `--limit` modest; the full set stays in `data/processed`
for the Phase 6 notebooks.

## Public datasets

Download manually into `data/raw/` (gitignored):
- OkCupid Profiles (Kaggle) → `datasets.load_okcupid(path)`
- Columbia Speed Dating (Kaggle) → `datasets.load_speed_dating(path)`

## Design note (for the viva)

`compatibility.true_compatibility` is the **hidden ground truth** the simulator
samples from — deliberately *not* the model the app ranks with. A latent
`attractiveness` (Beta-distributed) makes a few profiles very popular, creating
the exposure inequality that Phase 6's fairness re-ranking must correct.
