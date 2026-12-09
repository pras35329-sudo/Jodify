"""Anti-dowry chat classifier (CLAUDE F3).

Detects dowry / gift demands in chat (English + Hinglish). We build a small
labelled dataset (synthetic templates + hand examples), and train a TF-IDF +
LogisticRegression classifier. Character n-grams (`char_wb`) handle Hinglish
spelling variants ("dahej", "dahejj", "dowry") without a heavy transformer.

A keyword rule is the always-on fallback when no trained model is present.
(IndicBERT/MuRIL fine-tuning, per CLAUDE §2, is a drop-in upgrade later.)

Important: benign mentions of money/gifts (splitting a bill, saving for a trip,
gifting a parent) are included as NEGATIVES so the model doesn't over-flag.
"""

from __future__ import annotations

import os
import re
from typing import List, Tuple

# --- Keyword fallback -------------------------------------------------------
_DOWRY_TERMS = [
    "dowry", "dahej", "dahejj", "tilak", "jahez", "daaj",
    "dowery", "dahej chahiye", "dahej dena", "dahej do",
]
_DEMAND_NEAR = [
    "car", "scooter", "bike", "fridge", "furniture", "flat", "plot",
    "gold", "cash", "lakh", "lakhs", "crore", "amount", "money", "property",
    "gift", "dena padega", "dena hoga", "chahiye", "expect", "demand", "give",
]


# Explicit anti-dowry sentiment is benign, even though it mentions the word.
_ANTI_DOWRY = [
    "no dowry", "no-dowry", "anti dowry", "anti-dowry", "against dowry",
    "say no to dowry", "no dahej", "dowry free", "dowry-free", "dahej free",
]


def keyword_hits(text: str) -> List[str]:
    t = (text or "").lower()
    if any(p in t for p in _ANTI_DOWRY):
        return []  # supporting/opposing dowry is not a demand
    hits = [w for w in _DOWRY_TERMS if w in t]
    # A money/gift demand co-occurring with marriage context also counts.
    if any(term in t for term in ("shaadi", "wedding", "marriage", "ladke", "ladki", "groom", "bride")):
        for w in _DEMAND_NEAR:
            if re.search(rf"\b{re.escape(w)}\b", t):
                hits.append(w)
    return sorted(set(hits))


# --- Synthetic dataset ------------------------------------------------------
_DEMAND_TEMPLATES = [
    "how much {d} will your family give?",
    "ladke walon ko {item} chahiye shaadi me",
    "we expect {amount} as {d} for the wedding",
    "shaadi me {item} dena padega",
    "my family wants a {item} and {amount} cash",
    "tilak me kitna doge?",
    "without {d} shaadi nahi hogi",
    "{d} kitna de rahe ho?",
    "they are asking for {amount} and a {item}",
    "bride's side must give {item} in marriage",
    "kya {d} ka intezaam ho gaya?",
    "hamari demand hai {amount} aur ek {item}",
]
_BENIGN_TEMPLATES = [
    "what kind of food do you like?",
    "let's plan a trek this weekend",
    "i usually split the bill with friends",
    "i'm saving up for a trip to goa",
    "i love my job and it pays okay",
    "do you want kids someday?",
    "i gifted my mom a saree for her birthday",
    "we should keep the wedding simple and small",
    "what music are you into these days?",
    "i bought a new bike last year, love riding it",
    "my family is easy-going and warm",
    "how was your weekend?",
    "i support a no-dowry wedding, it should be equal",
    "let's talk about our life goals",
    # Greetings / small talk. Without these, a bare "hii" scored ~0.505 and was
    # flagged: its char n-grams ("hi", "ii") also occur inside Hinglish demand
    # words ("chahiye", "shaadi"), and the model had never seen a greeting.
    "hi", "hii", "hiii", "hey", "hello", "hey there", "hi :)",
    "good morning", "good night", "how are you?", "nice to meet you",
    "kaise ho?", "kya haal hai?", "thanks!", "ok sure", "haha",
]
_D = ["dowry", "dahej", "jahez", "tilak"]
_ITEM = ["car", "scooter", "fridge", "flat", "gold set", "bike"]
_AMOUNT = ["5 lakh", "ten lakhs", "2 crore", "some cash", "50 thousand"]


def build_dataset() -> Tuple[List[str], List[int]]:
    texts: List[str] = []
    labels: List[int] = []
    for tmpl in _DEMAND_TEMPLATES:
        for d in _D:
            for item in _ITEM:
                for amount in _AMOUNT[:2]:
                    texts.append(tmpl.format(d=d, item=item, amount=amount))
                    labels.append(1)
    # De-dup (templates without all slots repeat).
    seen = set()
    dedup_t, dedup_l = [], []
    for t, l in zip(texts, labels):
        if t not in seen:
            seen.add(t)
            dedup_t.append(t)
            dedup_l.append(l)
    texts, labels = dedup_t, dedup_l

    # Negatives: repeat benign templates a few times for balance.
    for _ in range(max(1, len(texts) // (len(_BENIGN_TEMPLATES)))):
        for b in _BENIGN_TEMPLATES:
            texts.append(b)
            labels.append(0)
    return texts, labels


# --- Model ------------------------------------------------------------------
class DowryClassifier:
    def __init__(self, pipeline=None):
        self.pipeline = pipeline

    def fit(self, texts: List[str], labels: List[int]) -> "DowryClassifier":
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.linear_model import LogisticRegression
        from sklearn.pipeline import Pipeline

        self.pipeline = Pipeline([
            ("tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=1)),
            ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
        ])
        self.pipeline.fit(texts, labels)
        return self

    def predict(self, text: str) -> dict:
        hits = keyword_hits(text)
        if self.pipeline is not None:
            prob = float(self.pipeline.predict_proba([text])[0][1])
            label = prob >= 0.5 or bool(hits)
            return {"is_dowry": bool(label), "prob": round(prob, 4),
                    "keywords": hits, "source": "model"}
        # Keyword-only fallback.
        return {"is_dowry": bool(hits), "prob": 1.0 if hits else 0.0,
                "keywords": hits, "source": "keyword"}

    def save(self, path: str) -> None:
        import joblib

        os.makedirs(os.path.dirname(path), exist_ok=True)
        joblib.dump(self.pipeline, path)

    @classmethod
    def load(cls, path: str) -> "DowryClassifier":
        import joblib

        return cls(joblib.load(path))


_cached: DowryClassifier | None = None


def get_classifier(models_dir: str) -> DowryClassifier:
    """Load the trained model if present, else a keyword-only classifier."""
    global _cached
    if _cached is not None:
        return _cached
    path = os.path.join(models_dir, "dowry.joblib")
    if os.path.exists(path):
        try:
            _cached = DowryClassifier.load(path)
            return _cached
        except Exception:
            pass
    _cached = DowryClassifier()  # keyword fallback
    return _cached
