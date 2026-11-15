"""Tests for Phase 9 signature features: simulator (F1), parents (F8)."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import parents  # noqa: E402
import simulator as sim  # noqa: E402


def _p(name, **kw):
    base = dict(
        name=name,
        blueprint={"finances": "joint", "chores_split": "equal", "living_arrangement": "nuclear"},
        financial={"spender_saver": 2, "wedding_budget": "low"},
        conflict={"forgot_plans": "collaborative", "in_laws": "validating"},
    )
    base.update(kw)
    return base


def test_simulator_detects_friction_from_mismatch():
    a = _p("Aarav")
    b = _p(
        "Diya",
        blueprint={"finances": "separate", "chores_split": "hire_help", "living_arrangement": "joint"},
        financial={"spender_saver": 5, "wedding_budget": "high"},
        conflict={"forgot_plans": "volatile", "in_laws": "volatile"},
    )
    out = sim.simulate(a, b, use_llm=False)
    assert out["source"] == "fallback"
    assert len(out["friction_points"]) >= 2
    assert len(out["discussion_questions"]) == 3
    assert "prediction" in out["disclaimer"].lower()


def test_simulator_finds_strengths_when_aligned():
    a = _p("A")
    out = sim.simulate(a, dict(a), use_llm=False)
    assert len(out["strengths"]) >= 1
    # Identical blueprints → no mismatches.
    assert out["friction_points"] == [] or all(
        "money" not in f["area"].lower() for f in out["friction_points"]
    )


def test_parents_fallback_has_points_and_tips():
    out = parents.generate("later_timeline", use_llm=False)
    assert out["source"] == "fallback"
    assert out["talking_points"] and out["tips"]
    assert out["safety_note"] is None


def test_parents_lgbtq_includes_safety_note():
    out = parents.generate("lgbtq", use_llm=False)
    assert out["safety_note"] and "safe" in out["safety_note"].lower()


def test_parents_unknown_topic_defaults():
    out = parents.generate("nonsense", use_llm=False)
    assert out["topic"] == "later_timeline"
