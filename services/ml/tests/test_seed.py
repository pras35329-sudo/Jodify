"""Tests for the Phase 4 seed generator, compatibility, and simulator."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pandas as pd  # noqa: E402

from seed.compatibility import mutually_eligible, true_compatibility  # noqa: E402
from seed.datasets import normalize_okcupid, normalize_speed_dating  # noqa: E402
from seed.generate import generate_users, summarize  # noqa: E402
from seed.interactions import simulate  # noqa: E402


def test_generation_is_deterministic():
    a = generate_users(200, seed=7)
    b = generate_users(200, seed=7)
    assert [u.display_name for u in a] == [u.display_name for u in b]
    assert [u.gender for u in a] == [u.gender for u in b]


def test_users_are_valid_and_adult():
    users = generate_users(500, seed=1)
    assert len(users) == 500
    for u in users:
        assert u.age >= 18
        assert u.interested_in, "everyone should be interested in at least one gender"
        assert 1 <= u.big5["openness"] <= 5
        assert u.display_name


def test_lgbtq_representation_in_target_band():
    users = generate_users(2000, seed=3)
    frac = summarize(users)["lgbtq_fraction"]
    # Target ~15-20%; allow a reasonable sampling band.
    assert 0.13 <= frac <= 0.23, f"LGBTQ+ fraction out of band: {frac}"


def test_true_compatibility_bounds_and_self():
    users = generate_users(50, seed=2)
    for u in users[:10]:
        assert true_compatibility(u, u) >= 0.8  # identical → high
    for a in users[:10]:
        for b in users[:10]:
            s = true_compatibility(a, b)
            assert 0.0 <= s <= 1.0


def test_simulator_produces_plausible_signal():
    users = generate_users(600, seed=5)
    res = simulate(users, seed=5, pool_size=30)
    assert res.stats["interactions"] > 0
    assert 0.05 <= res.stats["like_rate"] <= 0.95
    assert res.stats["mutual_matches"] >= 0
    # Every interaction must be between mutually-eligible users.
    by_id = {u.seed_id: u for u in users}
    for a, b, _ in res.interactions[:200]:
        assert mutually_eligible(by_id[a], by_id[b])


def test_normalize_okcupid_minimal():
    df = pd.DataFrame(
        {
            "age": [29],
            "sex": ["f"],
            "orientation": ["straight"],
            "location": ["pune, maharashtra"],
            "essay0": ["<br>I love <b>trekking</b>"],
        }
    )
    out = normalize_okcupid(df)
    assert out.loc[0, "gender"] == "woman"
    assert out.loc[0, "city"] == "pune"
    assert "trekking" in out.loc[0, "bio"]
    assert "<b>" not in out.loc[0, "bio"]


def test_normalize_speed_dating_selects_columns():
    df = pd.DataFrame(
        {"iid": [1], "pid": [2], "match": ["1"], "dec": ["1"], "attr": [7], "extra": [9]}
    )
    out = normalize_speed_dating(df)
    assert "extra" not in out.columns
    assert out.loc[0, "match"] == 1
