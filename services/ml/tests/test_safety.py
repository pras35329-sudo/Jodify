"""Tests for Phase 8 trust & safety: dowry (F3), moderation, fraud."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import dowry  # noqa: E402
import faceverify  # noqa: E402
import fraud  # noqa: E402
import imagemod  # noqa: E402
import moderation  # noqa: E402


# --- Dowry (F3) ------------------------------------------------------------
def test_dowry_keywords():
    assert dowry.keyword_hits("shaadi me dahej aur car chahiye")
    assert "dowry" in dowry.keyword_hits("how much dowry will you give")
    assert dowry.keyword_hits("what food do you like?") == []
    # Anti-dowry sentiment must not be flagged as a demand.
    assert dowry.keyword_hits("i support a no-dowry wedding") == []


def test_dowry_classifier_learns():
    texts, labels = dowry.build_dataset()
    clf = dowry.DowryClassifier().fit(texts, labels)
    assert clf.predict("ladke walon ko car chahiye shaadi me")["is_dowry"]
    assert not clf.predict("let's go for a trek this weekend")["is_dowry"]


# Regression: plain greetings were flagged as dowry in live chats ("hii" scored 0.505).
GREETINGS = ["hii", "Hiii", "hi", "hey", "hello", "Hi there!", "good morning", "kaise ho"]


def test_dowry_classifier_ignores_greetings():
    texts, labels = dowry.build_dataset()
    clf = dowry.DowryClassifier().fit(texts, labels)
    for g in GREETINGS:
        assert not clf.predict(g)["is_dowry"], g


def test_moderation_does_not_flag_greetings():
    # Uses the saved (deployed) model, so this also checks models/dowry.joblib.
    for g in GREETINGS:
        assert not moderation.moderate_text(g)["flagged"], g
    # ...while a real demand is still caught.
    assert moderation.moderate_text("my parents expect 10 lakh cash and a car as dowry")["label"] == "dowry"


# --- Moderation ------------------------------------------------------------
def test_moderation_flags_scam():
    v = moderation.moderate_text("send me money on upi, my gpay number is 9876543210")
    assert v["flagged"] and v["label"] == "scam"


def test_moderation_flags_dowry():
    v = moderation.moderate_text("without dahej shaadi nahi hogi")
    assert v["flagged"] and v["label"] == "dowry"


def test_moderation_flags_toxicity():
    v = moderation.moderate_text("you are an idiot, shut up")
    assert v["flagged"] and "toxicity" in v["labels"]


def test_moderation_passes_benign():
    v = moderation.moderate_text("I loved the trek last weekend, what about you?")
    assert not v["flagged"]


# --- Fraud (F13) -----------------------------------------------------------
def test_fraud_separates_fakes_from_normal():
    import random
    from sklearn.metrics import roc_auc_score

    rng = random.Random(1)
    normal = [
        fraud.features_from({
            "bio_len": rng.randint(80, 300), "n_interests": rng.randint(3, 7),
            "age": rng.randint(23, 40), "likes_sent": rng.randint(5, 30),
            "passes_sent": rng.randint(10, 40), "mutual": rng.randint(0, 5),
        })
        for _ in range(200)
    ]
    model = fraud.FraudModel().fit(normal)
    fakes = fraud.make_synthetic_fakes(200, seed=2)
    scores = ([model.score(x)["anomaly_score"] for x in normal]
              + [model.score(x)["anomaly_score"] for x in fakes])
    y = [0] * len(normal) + [1] * len(fakes)
    assert roc_auc_score(y, scores) > 0.8


def test_fraud_feature_length():
    assert len(fraud.features_from({})) == len(fraud.FEATURE_NAMES)


# --- Optional heavy models degrade gracefully ------------------------------
def test_image_and_face_fallback_without_models():
    # No NudeNet / DeepFace installed in the test env → available False.
    r = imagemod.check_nsfw("not-a-real-image")
    assert r["available"] in (False, True)  # never raises
    fv = faceverify.verify("x", "y")
    assert fv["available"] in (False, True)
