"""Tests for Phase 12: survey generation, persona clustering, topics."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import research  # noqa: E402


def test_survey_generation_shape():
    rows = research.generate_survey(100, seed=1)
    assert len(rows) == 100
    r = rows[0]
    assert set(q["id"] for q in research.QUESTIONS) <= set(r["answers"].keys())
    assert r["age_group"] in research.AGE_GROUPS


def test_dimension_scores():
    rows = research.generate_survey(1, seed=2)
    scores = research.dimension_scores(rows[0]["answers"])
    assert set(scores.keys()) == set(research.DIMENSIONS)
    assert all(1 <= v <= 5 for v in scores.values())


def test_persona_clustering_labels_personas():
    rows = research.generate_survey(400, seed=3)
    res = research.cluster_personas(rows)
    assert res["k"] >= 3
    assert res["clusters"]
    labels = {c["persona"] for c in res["clusters"]}
    # Should recover several distinct personas from the latent structure.
    assert len(labels) >= 3
    # Every cluster carries a feature mapping.
    assert all(c["features"] for c in res["clusters"])


def test_topics_lda_fallback():
    texts = [
        "money and finances make marriage hard to afford",
        "wedding costs and dowry are a financial burden",
        "my family pressures me about getting married soon",
        "parents and relatives keep asking about marriage",
        "career first, i want to focus on my job and work",
        "work and career growth matter before settling down",
    ] * 3
    res = research.topics(texts, n_topics=3)
    assert res["backend"] in ("lda", "bertopic")
    assert len(res["topics"]) >= 2
    assert all(t["words"] for t in res["topics"])
