"""Load a subset of the synthetic seed data into a live Supabase project.

Uses the SERVICE ROLE key (bypasses RLS) — run server-side only, never ship it
to the browser. Idempotent-ish: skips users whose seed email already exists.

Env required:
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

Usage (from services/ml):
  python -m seed.run load --limit 200 --interactions-limit 5000

Creating thousands of auth users is slow, so default limits are modest; the full
dataset still lives in data/processed for the notebooks.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Dict, List

SEED_EMAIL = "seed+{sid}@jodify.test"
SEED_PASSWORD = "Jodify-demo-0000!"  # demo-only accounts


def _client():
    try:
        from supabase import create_client
    except ImportError as exc:  # pragma: no cover
        raise SystemExit(
            "Install the loader deps: pip install -r services/ml/seed/requirements-seed.txt"
        ) from exc
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise SystemExit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.")
    return create_client(url, key)


def _read_users(data_dir: Path, limit: int) -> List[dict]:
    users: List[dict] = []
    with (data_dir / "seed_users.jsonl").open(encoding="utf-8") as f:
        for line in f:
            users.append(json.loads(line))
            if len(users) >= limit:
                break
    return users


def load(data_dir: str | Path, limit: int = 200, interactions_limit: int = 5000) -> None:
    sb = _client()
    data_dir = Path(data_dir)
    users = _read_users(data_dir, limit)
    seed_to_uid: Dict[int, str] = {}

    print(f"Creating {len(users)} demo users…")
    for u in users:
        email = SEED_EMAIL.format(sid=u["seed_id"])
        try:
            res = sb.auth.admin.create_user(
                {"email": email, "password": SEED_PASSWORD, "email_confirm": True}
            )
            uid = res.user.id
        except Exception as e:  # already exists or rate limited
            print(f"  skip {email}: {e}")
            continue
        seed_to_uid[u["seed_id"]] = uid
        _fill_profile(sb, uid, u)

    print(f"Linked {len(seed_to_uid)} users. Loading interactions…")
    _load_interactions(sb, data_dir, seed_to_uid, interactions_limit)
    _load_survey(sb, data_dir)
    print("Done.")


def _load_survey(sb, data_dir: Path) -> None:
    path = data_dir / "seed_survey.jsonl"
    if not path.exists():
        return
    rows = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            s = json.loads(line)
            rows.append({
                "consent": True,
                "answers": s["answers"],
                "age_group": s["age_group"],
                "gender": s["gender"],
                "city_tier": s["city_tier"],
            })
    for i in range(0, len(rows), 500):
        sb.table("survey_responses").insert(rows[i : i + 500]).execute()
    print(f"  inserted {len(rows)} survey responses")


def _fill_profile(sb, uid: str, u: dict) -> None:
    # Profile row was auto-created by the handle_new_user trigger.
    sb.table("profiles").update(
        {
            "display_name": u["display_name"],
            "full_name": u["full_name"],
            "date_of_birth": u["date_of_birth"],
            "bio": u["bio"],
            "interests": u["interests"],
            "gender": u["gender"],
            "pronouns": u["pronouns"],
            "relationship_intent": u["relationship_intent"],
            "marriage_timeline": u["marriage_timeline"],
            "kids": u["kids"],
            "city": u["city"],
            "city_tier": u["city_tier"],
            "mother_tongue": u["mother_tongue"],
            "profession": u["profession"],
            "diet": u["diet"],
            "height_cm": u["height_cm"],
            "no_dowry_pledge": u["no_dowry_pledge"],
            "discreet_mode": u["discreet_mode"],
            "onboarding_completed": True,
        }
    ).eq("id", uid).execute()

    sb.table("identity").upsert(
        {
            "user_id": uid,
            "orientation": u["orientation"],
            "show_orientation_publicly": u["show_orientation_publicly"],
        },
        on_conflict="user_id",
    ).execute()

    sb.table("preferences").upsert(
        {
            "user_id": uid,
            "interested_in": u["interested_in"],
            "age_min": max(18, u["age"] - 6),
            "age_max": u["age"] + 6,
            "acceptable_intents": [u["relationship_intent"]],
        },
        on_conflict="user_id",
    ).execute()

    sb.table("blueprint").upsert(
        {"user_id": uid, **u["blueprint"]}, on_conflict="user_id"
    ).execute()

    for section, answers in (
        ("personality_values", {"big5": u["big5"], "values": u["values"]}),
        ("financial", u["financial"]),
        ("wedding", u["wedding"]),
        ("conflict", u["conflict"]),
    ):
        sb.table("questionnaire_answers").upsert(
            {"user_id": uid, "section": section, "answers": answers},
            on_conflict="user_id,section",
        ).execute()


def _load_interactions(sb, data_dir: Path, seed_to_uid: Dict[int, str], limit: int) -> None:
    import csv

    rows = []
    with (data_dir / "seed_interactions.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            a = int(r["actor_seed_id"])
            b = int(r["target_seed_id"])
            if a in seed_to_uid and b in seed_to_uid:
                rows.append(
                    {
                        "actor_id": seed_to_uid[a],
                        "target_id": seed_to_uid[b],
                        "type": r["type"],
                    }
                )
            if len(rows) >= limit:
                break
    # Insert in chunks.
    for i in range(0, len(rows), 500):
        sb.table("interactions").insert(rows[i : i + 500]).execute()
    print(f"  inserted {len(rows)} interactions")
