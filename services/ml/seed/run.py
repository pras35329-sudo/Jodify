"""Seed-data CLI.

From services/ml:
  python -m seed.run generate --users 3000 --seed 42
  python -m seed.run load --limit 200
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

# data/processed relative to the repo root (../../data from services/ml).
DEFAULT_OUT = Path(__file__).resolve().parents[3] / "data" / "processed"


def cmd_generate(args: argparse.Namespace) -> None:
    import research  # from services/ml (on path when run as `python -m seed.run`)

    from .generate import generate_users, summarize, write_users
    from .interactions import simulate, write_interactions

    out = Path(args.out)
    print(f"Generating {args.users} users (seed={args.seed})…")
    users = generate_users(args.users, seed=args.seed)
    path = write_users(users, out)
    summary = summarize(users)

    print("Simulating interactions…")
    result = simulate(users, seed=args.seed, pool_size=args.pool_size)
    write_interactions(result, out)
    summary.update(result.stats)

    print(f"Generating {args.survey} survey responses…")
    survey = research.generate_survey(args.survey, seed=args.seed)
    (out / "seed_survey.jsonl").write_text(
        "\n".join(json.dumps(s) for s in survey), encoding="utf-8"
    )
    summary["survey_responses"] = len(survey)

    (out / "seed_summary.json").write_text(json.dumps(summary, indent=2))
    print(f"Wrote {path.name}, seed_interactions.csv, seed_replies.csv to {out}")
    print(json.dumps(summary, indent=2))


def cmd_load(args: argparse.Namespace) -> None:
    from .supabase_loader import load

    load(args.src, limit=args.limit, interactions_limit=args.interactions_limit)


def main() -> None:
    p = argparse.ArgumentParser(prog="seed")
    sub = p.add_subparsers(required=True)

    g = sub.add_parser("generate", help="Generate synthetic users + interactions")
    g.add_argument("--users", type=int, default=3000)
    g.add_argument("--seed", type=int, default=42)
    g.add_argument("--pool-size", type=int, default=40)
    g.add_argument("--survey", type=int, default=400)
    g.add_argument("--out", type=str, default=str(DEFAULT_OUT))
    g.set_defaults(func=cmd_generate)

    l = sub.add_parser("load", help="Load a subset into Supabase (needs service role)")
    l.add_argument("--limit", type=int, default=200)
    l.add_argument("--interactions-limit", type=int, default=5000)
    l.add_argument("--src", type=str, default=str(DEFAULT_OUT))
    l.set_defaults(func=cmd_load)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
