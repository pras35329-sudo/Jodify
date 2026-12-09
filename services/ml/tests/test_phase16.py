"""Phase 15/16 tests: survey statistics, honest NLP evaluation, SHAP,
NFHS observatory, Readiness causal estimators, Money Map, tone coach."""

import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import coach  # noqa: E402
import money  # noqa: E402
import observatory  # noqa: E402
import readiness  # noqa: E402
import safety_nlp  # noqa: E402
import stats  # noqa: E402
from research import QUESTIONS  # noqa: E402


# --- stats -------------------------------------------------------------------
def test_cronbach_alpha_known_values():
    # Perfectly consistent items → α = 1; independent noise → α ≈ 0.
    same = [[v, v, v] for v in range(1, 6)] * 4
    assert abs(stats.cronbach_alpha(same) - 1.0) < 1e-9
    rng = random.Random(0)
    noise = [[rng.randint(1, 5) for _ in range(3)] for _ in range(400)]
    assert abs(stats.cronbach_alpha(noise)) < 0.2


def test_holm_is_monotone_and_conservative():
    adj = stats.holm([0.01, 0.04, 0.03, 0.2])
    assert adj[0] == 0.04 and all(a >= p for a, p in zip(adj, [0.01, 0.04, 0.03, 0.2]))


def test_sus_scoring_extremes():
    best = {f"q{i}": (5 if i % 2 else 1) for i in range(1, 11)}
    worst = {f"q{i}": (1 if i % 2 else 5) for i in range(1, 11)}
    assert stats.sus_score(best) == 100.0 and stats.sus_score(worst) == 0.0
    assert stats.sus_grade(68) == "C"


def _synthetic_respondents(n=200, seed=1):
    rng = random.Random(seed)
    rows = []
    for _ in range(n):
        fin = rng.randint(1, 5)
        a = {q["id"]: (fin if q["dim"] == "finance" else rng.randint(1, 5)) for q in QUESTIONS}
        intent = 5 if fin <= 2 and rng.random() < 0.85 else (2 if fin >= 4 and rng.random() < 0.85 else 3)
        rows.append({"consent": True, "answers": a, "gender": rng.choice(["woman", "man"]),
                     "city_tier": rng.choice(["metro", "tier_2"]), "age_group": "18-24",
                     "outcome": {"intent_3y": intent}, "meta": {"attention_ok": True, "duration_ms": 120000}})
    return rows


def test_quality_filters_drop_bad_responses():
    good = _synthetic_respondents(3)
    bad_attention = dict(good[0], meta={"attention_ok": False, "duration_ms": 90000})
    too_fast = dict(good[1], meta={"attention_ok": True, "duration_ms": 10000})
    straight = dict(good[2], answers={q["id"]: 3 for q in QUESTIONS})
    kept, dropped = stats.clean(good + [bad_attention, too_fast, straight])
    assert len(kept) == 3 and dropped["attention"] == 1 and dropped["too_fast"] == 1 and dropped["straight_lined"] == 1


def test_intention_model_finds_the_planted_driver():
    rep = stats.survey_report(_synthetic_respondents())
    coefs = {c["dimension"]: c for c in rep["intention"]["coefficients"]}
    # Finance was planted as the barrier that lowers marriage intention.
    assert coefs["finance"]["odds_ratio"] < 0.5
    assert coefs["finance"]["p"] is None or coefs["finance"]["p"] < 0.01
    assert rep["reliability"]["per_dimension"]  # α computed


def test_paired_wilcoxon_detects_shift():
    a = [3.0 + 0.8 + random.Random(i).random() * 0.2 for i in range(25)]
    b = [3.0 + random.Random(i + 99).random() * 0.2 for i in range(25)]
    r = stats.paired_wilcoxon(a, b)
    assert not r["underpowered"] and r["p"] < 0.001 and r["pct_a_better"] == 100.0


# --- honest NLP ----------------------------------------------------------------
def test_grouped_split_never_leaks_templates():
    from sklearn.model_selection import GroupKFold

    X, y, g = safety_nlp.build_dataset()
    for tr, te in GroupKFold(n_splits=5).split(X, y, g):
        assert not ({g[i] for i in tr} & {g[i] for i in te})


def test_challenge_set_is_not_generated_from_templates():
    X, _, _ = safety_nlp.build_dataset()
    gen = {x.lower().strip(" ?!.") for x in X}
    assert not any(t.lower().strip(" ?!.") in gen for t, _ in safety_nlp.CHALLENGE)


def test_rules_respect_anti_dowry_negation():
    assert safety_nlp.rules_predict("no dowry, just us") == "safe"
    assert safety_nlp.rules_predict("dahej mein car chahiye") == "dowry"


def test_tfidf_model_learns_classes():
    X, y, _ = safety_nlp.build_dataset()
    m = safety_nlp.make_tfidf_model().fit(X, y)
    assert m.predict(["shaadi mein 10 lakh dena padega"])[0] == "dowry"
    assert m.predict(["share the otp you got"])[0] == "scam"
    assert m.predict(["how was your weekend trek"])[0] == "safe"


# --- SHAP ----------------------------------------------------------------------
def test_linear_shap_is_exact_and_matches_shap_library():
    import numpy as np

    from reciprocal import FEATURE_NAMES, ReciprocalModel, pair_features

    rng = np.random.default_rng(0)
    X = rng.random((400, len(FEATURE_NAMES))).tolist()
    y = [int(row[0] + 0.5 * row[3] + rng.normal(0, 0.2) > 0.9) for row in X]
    m = ReciprocalModel().fit(X, y)
    a = {"blueprint": {"finances": "joint"}, "interests": ["x", "y"], "values": ["family"], "age": 27, "city": "Pune"}
    b = {"blueprint": {"finances": "joint"}, "interests": ["x"], "values": ["family"], "age": 29, "city": "Pune"}
    s = m.shap_values(a, b)
    x = pair_features(a, b)
    logit = float(m.clf.decision_function([x])[0])
    assert abs(s["log_odds"] - logit) < 1e-9  # additivity: base + Σφ = f(x)
    try:
        import shap

        # Use ALL rows as background (the library otherwise subsamples to 100,
        # which shifts the feature means slightly).
        bg = shap.maskers.Independent(np.array(X), max_samples=len(X))
        expl = shap.LinearExplainer(m.clf, bg)
        ref = expl.shap_values(np.array([x]))[0]
        ours = np.array([s["values"][f] for f in FEATURE_NAMES])
        assert np.allclose(ours, ref, atol=1e-6)
    except ImportError:
        pass


# --- Observatory -------------------------------------------------------------------
def test_observatory_uses_official_data_and_education_is_positive():
    rep = observatory.report()
    assert [r["round"] for r in rep["national"]] == ["NFHS-3", "NFHS-4", "NFHS-5"]
    edu = rep["cross_section"]["coefficients"][0]
    assert edu["coef"] > 0 and edu["p"] < 0.05
    assert not any(observatory._is_composite(s["state"]) for s in rep["states_nfhs5"])


# --- Readiness Lab -------------------------------------------------------------
def test_aipw_corrects_selection_bias_and_cace_recovers_effect():
    p = readiness.simulate_panel(n=3000, true_effect=-8.0)
    res = readiness.analyze(p["y"], p["d"], p["X"], z=p["z"], baseline=p["baseline"])
    assert abs(res["aipw"]["ate"] - (-8.0)) < abs(res["naive"] - (-8.0))  # AIPW beats naive
    lo, hi = res["aipw"]["ci95"]
    assert lo <= -8.0 <= hi or abs(res["aipw"]["ate"] + 8) < 1.0
    assert abs(res["encouragement"]["cace"] + 8.0) < 2.5


def test_readiness_index_ignores_personal_priorities():
    base = {q["id"]: 2 for q in QUESTIONS}
    career_first = dict(base, **{q["id"]: 5 for q in QUESTIONS if q["dim"] in ("career", "independence", "childfree")})
    assert readiness.score(base)["readiness"] == readiness.score(career_first)["readiness"]


def test_assignment_is_deterministic_and_balanced():
    arms = [readiness.assign_arm(f"user{i}", "exp1") for i in range(2000)]
    assert arms[:50] == [readiness.assign_arm(f"user{i}", "exp1") for i in range(50)]
    assert 0.45 < arms.count("nudge") / len(arms) < 0.55


# --- Money Map & tone coach -------------------------------------------------------
def test_money_smaller_wedding_is_never_later():
    people = [{"income": 60000, "expenses": 38000, "savings": 200000}]
    trad = money.run({"people": people, "style": "traditional"})
    small = money.run({"people": people, "style": "small"})
    assert (small["median_months"] or 999) <= (trad["median_months"] or 999)
    assert 0.0 <= small["p_ready_by_target"] <= 1.0


def test_tone_coach_flags_horsemen_and_passes_gentle():
    assert "criticism" in coach.analyze_tone("you never listen to me")["flags"]
    assert coach.analyze_tone("I felt hurt when plans changed, can we talk?")["gentle"]
