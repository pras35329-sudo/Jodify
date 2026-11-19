"""Tests for Phase 14 matching v3: ECDA daily batch + research-grounded scoring."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import ecda  # noqa: E402
import scoring  # noqa: E402


# --- ECDA -------------------------------------------------------------------
def _star_market():
    """10 viewers who all rank 'star' first; 'star' would be shown to everyone."""
    pairs = []
    for i in range(10):
        u = f"u{i}"
        pairs.append((u, "star", 0.5, 0.9))           # everyone loves star
        pairs.append((u, f"r{i}", 0.3, 0.6))          # each has a decent personal option
        pairs.append((u, f"r{(i + 1) % 10}", 0.25, 0.5))
    return pairs


def test_ecda_respects_receiver_budget():
    pairs = _star_market()
    batch = ecda.ecda_assign(pairs, capacity=1, budget=2.0, fill_budget_factor=1.0)
    shown_star = sum(1 for vs in batch.values() if "star" in vs)
    # budget 2.0 / w 0.9 → at most 2 viewers can be shown the star
    assert shown_star <= 2


def test_one_sided_congests():
    batch = ecda.one_sided_topk(_star_market(), capacity=1)
    assert sum(1 for vs in batch.values() if "star" in vs) == 10


def test_ecda_spreads_exposure_and_beats_baseline_on_effective_matches():
    pairs = _star_market()
    base = ecda.batch_metrics(ecda.one_sided_topk(pairs, capacity=1), pairs)
    fair = ecda.batch_metrics(ecda.ecda_assign(pairs, capacity=1, budget=2.0), pairs)
    assert fair["likes_gini"] < base["likes_gini"]
    assert fair["exposure_coverage"] > base["exposure_coverage"]
    # Congestion-discounted matches: spreading out wins.
    assert fair["effective_matches"] > base["effective_matches"]


def test_ecda_fill_pass_avoids_empty_days():
    # Two viewers, one receiver with a tiny budget: the fill pass still serves both.
    pairs = [("a", "x", 0.5, 1.0), ("b", "x", 0.4, 1.0)]
    batch = ecda.ecda_assign(pairs, capacity=1, budget=1.0, fill_budget_factor=2.0)
    assert batch["a"] == ["x"] and batch["b"] == ["x"]


def test_ecda_capacity_and_no_duplicates():
    pairs = [("u", f"v{i}", 1 - i / 10, 0.1) for i in range(8)] + [("u", "v0", 0.99, 0.1)]
    batch = ecda.ecda_assign(pairs, capacity=5)
    assert len(batch["u"]) == 5 and len(set(batch["u"])) == 5
    assert batch["u"][0] == "v0"  # highest δ first


# --- Scoring v3 -------------------------------------------------------------
def test_parents_perspective_is_resolved():
    # A: "my side" + B: "their side" both mean A's parents → agreement.
    assert scoring.field_compat("caring_for_parents", "my_side", "their_side") == 1.0
    # Both "my side" → each expects their own parents → conflict.
    assert scoring.field_compat("caring_for_parents", "my_side", "my_side") < 0.5


def test_flexible_answers_are_compatible_not_mismatched():
    assert scoring.field_compat("career_after_marriage", "both_work", "flexible") >= 0.75
    assert scoring.field_compat("career_after_marriage", "both_work", "one_partner_home") == 0.0
    a = {"blueprint": {"career_after_marriage": "both_work"}}
    b = {"blueprint": {"career_after_marriage": "flexible"}}
    row = scoring.blueprint_comparison(a, b)[0]
    assert row["status"] == "flexible" and row["aligned"] is True


def test_hard_conflict_penalises_score():
    base = {"blueprint": {"career_after_marriage": "both_work", "finances": "joint"}}
    clash = {"blueprint": {"career_after_marriage": "one_partner_home", "finances": "joint"}}
    soft = {"blueprint": {"career_after_marriage": "flexible", "finances": "joint"}}
    assert scoring.hard_conflicts(base, clash) == ["career_after_marriage"]
    assert scoring.compatibility(base, clash)[0] < scoring.compatibility(base, soft)[0]


def test_gottman_same_style_stable_mismatch_risky():
    def c(x, y):
        return scoring.conflict_compat({"conflict": {"s": x}}, {"conflict": {"s": y}})

    assert c("avoidant", "avoidant") > c("avoidant", "volatile")      # stable type vs demand–withdraw
    assert c("validating", "validating") > c("validating", "avoidant")
    assert c("avoidant", "volatile") == min(
        c(x, y) for x in scoring._CONFLICT_STYLES for y in scoring._CONFLICT_STYLES
    )


def test_idf_rare_shared_interest_counts_more():
    scoring.set_interest_idf({"music": 900, "bouldering": 5, "films": 800}, 1000)
    try:
        rare = scoring.interest_overlap({"interests": ["bouldering", "films"]}, {"interests": ["bouldering", "music"]})
        common = scoring.interest_overlap({"interests": ["music", "films"]}, {"interests": ["music", "bouldering"]})
        assert rare > common
    finally:
        scoring.set_interest_idf({}, 0)
        scoring._INTEREST_IDF.clear()


def test_life_goals_kids_conflict():
    want = {"kids": "want", "marriage_timeline": "within_1_year", "relationship_intent": "marriage"}
    free = {"kids": "childfree", "marriage_timeline": "within_1_year", "relationship_intent": "marriage"}
    assert scoring.life_goals(want, dict(want)) == 1.0
    assert scoring.life_goals(want, free) < scoring.life_goals(want, dict(want))
    assert "plans for kids" in scoring.worth_discussing(want, free)
