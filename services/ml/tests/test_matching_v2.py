"""Tests for Phase 6: Gale-Shapley, fairness, evaluation metrics,
reciprocal + CF models."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import cf as cf_mod  # noqa: E402
import evaluation as ev  # noqa: E402
import fairness  # noqa: E402
import gale_shapley as gs  # noqa: E402
import reciprocal as rec  # noqa: E402


# --- Gale-Shapley ----------------------------------------------------------
def test_gale_shapley_classic_is_stable():
    # Classic example with a unique man-optimal stable matching.
    prop = {"m1": ["w1", "w2", "w3"], "m2": ["w2", "w1", "w3"], "m3": ["w1", "w2", "w3"]}
    acc = {"w1": ["m1", "m3", "m2"], "w2": ["m2", "m1", "m3"], "w3": ["m1", "m2", "m3"]}
    matching = gs.gale_shapley(prop, acc)
    assert gs.is_stable(matching, prop, acc)
    assert matching["m1"] == "w1"
    assert matching["m2"] == "w2"


def test_gale_shapley_detects_instability():
    prop = {"m1": ["w1", "w2"], "m2": ["w1", "w2"]}
    acc = {"w1": ["m1", "m2"], "w2": ["m1", "m2"]}
    good = gs.gale_shapley(prop, acc)
    assert gs.is_stable(good, prop, acc)
    # A deliberately bad matching has a blocking pair.
    bad = {"m1": "w2", "m2": "w1"}
    assert not gs.is_stable(bad, prop, acc)


# --- Fairness --------------------------------------------------------------
def test_gini_bounds():
    assert fairness.gini([5, 5, 5, 5]) == 0.0           # perfectly equal
    assert fairness.gini([0, 0, 0, 10]) > 0.6           # very unequal
    assert fairness.gini([]) == 0.0


def test_mmr_prefers_diversity_when_lambda_low():
    cands = ["a", "b", "c"]
    relevance = {"a": 1.0, "b": 0.95, "c": 0.5}
    # a and b are near-duplicates; c is different.
    sim = lambda x, y: 0.95 if {x, y} == {"a", "b"} else 0.1
    order = fairness.mmr_rerank(cands, relevance, sim, lambda_=0.5, k=2)
    assert order[0] == "a"
    assert order[1] == "c"  # diversity beats the near-duplicate b


def test_exposure_boosts_underexposed():
    rel = {"a": 0.8, "b": 0.8}
    adj = fairness.exposure_adjusted_scores(rel, {"a": 10, "b": 0}, strength=0.2)
    assert adj["b"] > adj["a"]


# --- Evaluation metrics ----------------------------------------------------
def test_ranking_metrics():
    rec_list = ["x", "y", "z", "w"]
    relevant = {"y", "w"}
    assert ev.precision_at_k(rec_list, relevant, 2) == 0.5
    assert ev.recall_at_k(rec_list, relevant, 4) == 1.0
    gains = {"x": 0, "y": 1, "z": 0, "w": 1}
    ndcg = ev.ndcg_at_k(rec_list, gains, 4)
    assert 0.0 < ndcg <= 1.0
    assert ev.reciprocal_hit_rate(rec_list, {"y"}, 2) == 0.5


# --- Reciprocal model ------------------------------------------------------
def test_reciprocal_harmonic_mean():
    assert rec.harmonic_mean(0.0, 0.9) == 0.0
    assert abs(rec.harmonic_mean(0.5, 0.5) - 0.5) < 1e-9
    # Harmonic mean <= arithmetic mean.
    assert rec.harmonic_mean(0.2, 0.8) < 0.5


def test_reciprocal_features_length():
    a = {"age": 28, "city": "Pune", "interests": ["x"], "values": ["family"],
         "big5": {"openness": 3}, "financial": {}, "conflict": {}, "blueprint": {}}
    feats = rec.pair_features(a, dict(a), target_popularity=0.3)
    assert len(feats) == len(rec.FEATURE_NAMES)


def test_reciprocal_fallback_without_model():
    a = {"age": 28, "interests": ["x", "y"], "values": ["family"], "big5": {"openness": 3},
         "financial": {}, "conflict": {}, "blueprint": {"finances": "joint"}}
    m = rec.ReciprocalModel()  # no trained clf
    p = m.p_like(a, dict(a))
    assert 0.0 <= p <= 1.0


# --- CF fallback -----------------------------------------------------------
def test_cf_svd_learns_something():
    # u1 and u2 both like i3 and i4 -> similar taste.
    interactions = [
        ("u1", "i3", "like"), ("u1", "i4", "like"),
        ("u2", "i3", "like"), ("u2", "i4", "like"),
        ("u3", "i5", "like"),
    ]
    m = cf_mod.CFModel().fit(interactions, [])
    assert m.backend == "svd"
    s = m.score_normalized("u1", "i3")
    assert 0.0 <= s <= 1.0
