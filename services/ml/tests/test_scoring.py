"""Tests for the Phase 5 compatibility scorer, explanation, and embeddings."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import embeddings as emb  # noqa: E402
import scoring  # noqa: E402


def _profile(**kw):
    base = dict(
        id="a",
        age=28,
        city="Pune",
        interests=["trekking", "cooking", "reading"],
        values=["family", "travel"],
        big5={"openness": 4, "conscientiousness": 3, "extraversion": 3,
              "agreeableness": 4, "calmness": 3},
        financial={"spender_saver": 3, "wedding_budget": "low"},
        conflict={"forgot_plans": "collaborative", "in_laws": "validating"},
        blueprint={"chores_split": "equal", "finances": "joint",
                   "living_arrangement": "nuclear"},
        relationship_intent="life_partnership",
        marriage_timeline="one_to_three_years",
    )
    base.update(kw)
    return base


def test_identical_profiles_score_high():
    a = _profile()
    score, comps = scoring.compatibility(a, dict(a))
    assert score >= 0.9
    assert set(comps).issuperset(
        {"blueprint", "values", "personality", "interests", "financial", "conflict"}
    )


def test_bio_semantic_only_when_embeddings_present():
    a, b = _profile(), _profile(id="b")
    _, comps = scoring.compatibility(a, b)
    assert "bio_semantic" not in comps
    a["bio_embedding"] = emb.embed_texts(["love trekking and books"])[0][0]
    b["bio_embedding"] = emb.embed_texts(["books and mountains"])[0][0]
    _, comps2 = scoring.compatibility(a, b)
    assert "bio_semantic" in comps2
    assert 0.0 <= comps2["bio_semantic"] <= 1.0


def test_score_in_bounds_for_opposite_profiles():
    a = _profile()
    b = _profile(
        id="b",
        city="Delhi",
        interests=["gaming"],
        values=["career"],
        big5={"openness": 1, "conscientiousness": 5, "extraversion": 1,
              "agreeableness": 1, "calmness": 5},
        financial={"spender_saver": 5, "wedding_budget": "high"},
        conflict={"forgot_plans": "volatile", "in_laws": "volatile"},
        blueprint={"chores_split": "hire_help", "finances": "separate",
                   "living_arrangement": "joint"},
    )
    score, _ = scoring.compatibility(a, b)
    assert 0.0 <= score <= 1.0
    assert score < 0.6


def test_blueprint_comparison_flags_alignment():
    a = _profile()
    b = _profile(id="b", blueprint={"chores_split": "equal", "finances": "separate",
                                    "living_arrangement": "nuclear"})
    rows = scoring.blueprint_comparison(a, b)
    aligned = {r["field"]: r["aligned"] for r in rows}
    assert aligned["chores_split"] is True
    assert aligned["finances"] is False


def test_explanation_surfaces_shared_interests_and_city():
    a, b = _profile(), _profile(id="b")
    sentence, factors = scoring.explanation(a, b)
    assert sentence.endswith(".")
    joined = " ".join(factors)
    assert "Pune" in joined
    assert "trekking" in joined or "cooking" in joined


def test_embeddings_dim_and_determinism():
    v1, model = emb.embed_texts(["hello world"])
    v2, _ = emb.embed_texts(["hello world"])
    assert len(v1[0]) == emb.DIM == 384
    assert v1 == v2  # deterministic (fallback or cached model)
    assert model in ("all-MiniLM-L6-v2", "hash-fallback")
