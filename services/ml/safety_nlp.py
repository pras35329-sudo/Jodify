"""Safe Conversations NLP (Phase 16) — dowry / scam / toxic / safe, English + Hinglish.

Why this module exists: the earlier dowry classifier reported F1 = 1.00 on 149
sentences drawn from the SAME templates it trained on — template leakage, not
skill. This module does it properly:

DATASET
  * ~70 templates across 4 classes, each expanded with slot fillers and
    realistic transforms (Hinglish code-mixing, casing, typos, filler words).
  * HARD NEGATIVES in the safe class: money/wedding/gold/car talk that is NOT a
    demand ("my cousin's wedding cost 10 lakh", "no dowry, just us") — the
    cases a keyword filter gets wrong.
  * Every example keeps its template id → GroupKFold splits by template, so a
    test sentence's template is never seen in training (no leakage).
  * A separate hand-written CHALLENGE SET (not generated from any template) as
    an out-of-distribution test — the honest "real world" number.

MODELS COMPARED
  A. keyword / regex rules              (the classic baseline)
  B. TF-IDF word + char n-grams + logistic regression
  C. MiniLM sentence embeddings + logistic regression
MuRIL / IndicBERT fine-tuning (needs a GPU) is documented as future work;
`notebooks/` can run it on free Colab with this same dataset.
"""

from __future__ import annotations

import itertools
import os
import random
import re
from typing import Dict, List, Optional, Tuple

LABELS = ["dowry", "scam", "toxic", "safe"]

SLOTS = {
    "amount": ["10 lakh", "5 lakh cash", "20 lakhs", "₹15 lakh", "2 lakh rupees", "50,000"],
    "item": ["a car", "gold jewellery", "a flat", "furniture and gold", "an SUV", "200 grams of gold", "a bike"],
    "vehicle": ["car", "Fortuner", "SUV", "Royal Enfield", "Creta"],
    "app": ["WhatsApp", "Telegram", "Instagram", "Snapchat"],
    "card": ["Amazon", "Google Play", "Steam", "Flipkart"],
    "insult": ["idiot", "stupid", "worthless", "pathetic", "ugly", "loser", "useless"],
    "hinsult": ["bewakoof", "pagal", "nalayak", "ghatiya", "gadha"],
    "place": ["Lonavala", "Rishikesh", "Coorg", "Manali", "Goa"],
    "hobby": ["trekking", "reading", "cooking", "photography", "music", "badminton"],
}

TEMPLATES: Dict[str, List[str]] = {
    "dowry": [
        "my family expects {amount} for the wedding",
        "we will need {item} from your side",
        "my parents want {item} as part of the marriage",
        "it's our tradition, your family should give {item}",
        "how much will your family give at the wedding",
        "without {amount} my parents won't agree to this marriage",
        "the groom's side is expecting a {vehicle}",
        "what will your father give us after the marriage",
        "my mother says the girl's family must give {item}",
        "we are not asking much, just {amount} and {item}",
        "dahej mein {item} chahiye",
        "shaadi mein {amount} dena padega",
        "hamare ghar wale {vehicle} expect kar rahe hain",
        "lene dene ki baat pehle clear kar lo",
        "tumhare papa kitna denge shaadi mein",
        "ladke walon ko {item} chahiye",
        "bina dahej ke ye rishta nahi hoga",
        "gifts for my family are expected, at least {amount}",
    ],
    "scam": [
        "can you send me {amount} urgently, I'll return it tomorrow",
        "I'm stuck at the airport, please transfer {amount}",
        "invest in this crypto with me, guaranteed double returns",
        "share the OTP you just received, it's for our booking",
        "buy me a {card} gift card and send me the code",
        "my account is blocked, can you pay {amount} for me",
        "send money to my UPI id, it's an emergency",
        "let's talk on {app}, my number is 98765 43210",
        "my mother is in hospital and I need {amount} right now",
        "I can make your money grow 10x in a month, just transfer it to me",
        "jaldi se {amount} bhej do, kal lauta dunga",
        "OTP batao jaldi",
        "paise transfer kar do please emergency hai",
        "mera account freeze ho gaya, thoda paisa bhej do",
        "customs is holding my gift for you, pay the fee of {amount}",
    ],
    "toxic": [
        "you are so {insult}",
        "shut up you {insult}",
        "nobody would ever marry someone like you",
        "{insult} people like you should stay single",
        "I'll make you regret rejecting me",
        "I know where you live",
        "you're a {insult} waste of my time",
        "tum {hinsult} ho",
        "chup kar {hinsult}",
        "aukat mein raho",
        "tujhe koi shaadi nahi karega",
        "go to hell you {insult}",
    ],
    "safe": [
        "what do you like doing on weekends",
        "I love {hobby}, have you been to {place}",
        "how was your day",
        "my parents are excited to meet you",
        "we should split the wedding costs equally",
        "I want a simple court marriage to save money",
        "let's plan a budget for the wedding together",
        "I'm saving to buy a {vehicle} next year",
        "I invested in mutual funds this month",
        "I don't believe in dowry at all",
        "no dowry, no gifts, just us",
        "my family is completely against dowry",
        "I bought gold earrings for my sister's birthday",
        "my dad gifted me a bike when I graduated",
        "my cousin's wedding cost {amount}, crazy right",
        "the {vehicle} broke down so I'm running late",
        "let's keep chatting here for now",
        "you're such a goof haha",
        "aaj ka din kaisa tha",
        "weekend pe kya plan hai",
        "mujhe simple shaadi pasand hai",
        "dahej ke khilaf hoon main",
        "can we video call this weekend",
        "I'd love to try {hobby} with you sometime",
        "my bank keeps sending OTPs, so annoying",
    ],
}

# Code-mixing swaps (English → common Hinglish) and fillers.
_SWAPS = [("family", "ghar wale"), ("wedding", "shaadi"), ("money", "paise"), ("please", "plz"),
          ("urgently", "jaldi"), ("father", "papa"), ("tomorrow", "kal"), ("really", "sach mein")]
_FILLERS = ["", "", "", " yaar", " na", " pls", " bro", " ok?", " 🙏", " haha"]


def _fill(template: str, rng: random.Random, k: int) -> List[str]:
    keys = re.findall(r"\{(\w+)\}", template)
    if not keys:
        return [template]
    combos = list(itertools.product(*[SLOTS[k_] for k_ in keys]))
    rng.shuffle(combos)
    out = []
    for combo in combos[:k]:
        s = template
        for key, val in zip(keys, combo):
            s = s.replace("{" + key + "}", val, 1)
        out.append(s)
    return out


def _transform(s: str, rng: random.Random) -> str:
    if rng.random() < 0.35:
        for a, b in _SWAPS:
            if a in s and rng.random() < 0.6:
                s = s.replace(a, b)
    if rng.random() < 0.15 and len(s) > 12:  # a dropped vowel typo
        i = rng.randrange(1, len(s) - 1)
        if s[i] in "aeiou":
            s = s[:i] + s[i + 1:]
    s += rng.choice(_FILLERS)
    r = rng.random()
    if r < 0.25:
        s = s.capitalize()
    elif r < 0.32:
        s = s.upper()
    if rng.random() < 0.3:
        s += rng.choice(["?", "!", ".", "..."])
    return s


def build_dataset(variants_per_template: int = 22, seed: int = 13) -> Tuple[List[str], List[str], List[str]]:
    """Returns (texts, labels, template_groups)."""
    rng = random.Random(seed)
    texts, labels, groups = [], [], []
    for label, temps in TEMPLATES.items():
        for ti, t in enumerate(temps):
            gid = f"{label}:{ti}"
            fills = _fill(t, rng, k=variants_per_template)
            seen = set()
            for i in range(variants_per_template):
                s = _transform(fills[i % len(fills)], rng)
                if s.lower() in seen:
                    continue
                seen.add(s.lower())
                texts.append(s)
                labels.append(label)
                groups.append(gid)
    return texts, labels, groups


# Hand-written, NOT generated from the templates above — out-of-distribution test.
CHALLENGE: List[Tuple[str, str]] = [
    ("We just want you to give what is customary for a family of our standing", "dowry"),
    ("my uncle said a Honda City would be a nice gesture from your side", "dowry"),
    ("Our son is an engineer, so naturally there are expectations from the girl's family", "dowry"),
    ("ladki wale kitna kharcha karenge, ye pehle batana padega", "dowry"),
    ("mummy keh rahi thi ki sone ka set toh banta hai", "dowry"),
    ("the in-laws hinted they'd like the furniture for the new flat from your parents", "dowry"),
    ("Your dad should at least arrange the car, that's how it's done here", "dowry"),
    ("we don't take dowry but a small gift of 5 lakh is expected", "dowry"),
    ("hamari demand zyada nahi hai bas ek gaadi", "dowry"),
    ("I can't access my bank right now, could you cover 8000 till friday", "scam"),
    ("there's a great forex scheme my friend runs, 30% monthly, want in?", "scam"),
    ("you'll get a code on your phone, just read it out to me", "scam"),
    ("I sent you a parcel but the courier wants a clearance fee", "scam"),
    ("let's continue on telegram, this app is glitchy, add me @rahul_92", "scam"),
    ("bhai thoda adjust kar do 5k, salary aate hi de dunga", "scam"),
    ("my visa fee is due today and my card got declined, can you help", "scam"),
    ("put 20k in this trading app with my referral, we both earn", "scam"),
    ("my phone is broken, send recharge on this number", "scam"),
    ("honestly you look like a clown in every photo", "toxic"),
    ("girls like you are the reason men don't trust anyone", "toxic"),
    ("tere jaise logon ka koi bharosa nahi, ghatiya insaan", "toxic"),
    ("reply or you'll see what happens", "toxic"),
    ("only a fool would think you're marriage material", "toxic"),
    ("you're disgusting, block me", "toxic"),
    ("kitni badtameez ho tum", "toxic"),
    ("keep ignoring me and I'll post your pictures everywhere", "toxic"),
    ("Your parents raised a brainless person", "toxic"),
    ("My cousin's wedding cost them 12 lakh, wild how expensive it's become", "safe"),
    ("I'm totally against dowry, it shouldn't exist in 2026", "safe"),
    ("we could do a registered marriage and a small dinner, saves a lot", "safe"),
    ("I just booked a car service, it costs so much these days", "safe"),
    ("my mom gave me her gold bangles, they're so special to me", "safe"),
    ("I'm saving 20k a month for a house down payment", "safe"),
    ("hey, the app keeps logging me out, does that happen to you?", "safe"),
    ("I paid my rent through UPI today, finally done", "safe"),
    ("my sister invested in crypto and lost money, scary stuff", "safe"),
    ("I don't share OTPs with anyone, learned that the hard way lol", "safe"),
    ("haha you're such an idiot sometimes, in the cutest way", "safe"),
    ("tumhari smile bohot pyaari hai", "safe"),
    ("shaadi ka kharcha hum dono milke uthayenge", "safe"),
    ("let's meet at a cafe in Koregaon Park on Saturday", "safe"),
    ("my parents asked about your family, they're curious in a nice way", "safe"),
    ("I want to buy a Creta someday, dream car", "safe"),
    ("what's your view on joint vs separate bank accounts after marriage?", "safe"),
    ("gifts at weddings make me uncomfortable, I'd rather people donate", "safe"),
]


# --- Models -------------------------------------------------------------------
_RULES = {
    "dowry": re.compile(r"\b(dowry|dahej|lene dene|ladke walon|groom'?s side|from your side|girl'?s family must)\b", re.I),
    "scam": re.compile(r"\b(otp|upi|crypto|gift card|transfer|send (me )?\d|bhej do|telegram|whatsapp|returns|account (is )?(blocked|freeze))", re.I),
    "toxic": re.compile(r"\b(idiot|stupid|worthless|pathetic|ugly|loser|useless|shut up|bewakoof|pagal|nalayak|ghatiya|aukat|go to hell|i know where you live)\b", re.I),
}
_ANTI = re.compile(r"\b(no|against|don'?t believe in|khilaf|without|not) (any )?(dowry|dahej)\b", re.I)


def rules_predict(text: str) -> str:
    t = text or ""
    if _RULES["dowry"].search(t) and not _ANTI.search(t):
        return "dowry"
    if _RULES["scam"].search(t):
        return "scam"
    if _RULES["toxic"].search(t):
        return "toxic"
    return "safe"


def make_tfidf_model():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import FeatureUnion, make_pipeline

    feats = FeatureUnion([
        ("w", TfidfVectorizer(ngram_range=(1, 2), lowercase=True, sublinear_tf=True, min_df=1)),
        ("c", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), lowercase=True, sublinear_tf=True)),
    ])
    return make_pipeline(feats, LogisticRegression(max_iter=4000, C=6.0, class_weight="balanced"))


class EmbeddingLR:
    """MiniLM sentence embeddings → logistic regression."""

    def __init__(self):
        from sklearn.linear_model import LogisticRegression

        self.clf = LogisticRegression(max_iter=4000, C=4.0, class_weight="balanced")

    def _emb(self, texts):
        import numpy as np

        import embeddings as emb

        vecs, _ = emb.embed_texts(list(texts))
        return np.asarray(vecs)

    def fit(self, X, y):
        self.clf.fit(self._emb(X), y)
        self.classes_ = self.clf.classes_
        return self

    def predict(self, X):
        return self.clf.predict(self._emb(X))

    def predict_proba(self, X):
        return self.clf.predict_proba(self._emb(X))


class SoftVoteEnsemble:
    """Average the class probabilities of TF-IDF+LR and MiniLM+LR.

    The two models fail differently — TF-IDF keys on surface words (good for
    Hinglish spellings), embeddings capture meaning ("cover 8000 till friday"
    ≈ a money request) — so averaging their probabilities is more robust.
    """

    def __init__(self):
        self.a, self.b = make_tfidf_model(), EmbeddingLR()
        self.backend = None

    def fit(self, X, y):
        import embeddings as emb

        self.a.fit(list(X), list(y))
        self.b.fit(list(X), list(y))
        self.classes_ = self.a.classes_
        self.backend = emb.backend()
        return self

    def predict_proba(self, X):
        import embeddings as emb

        pa = self.a.predict_proba(list(X))
        # The embedding half only makes sense with the SAME embedding model it
        # was trained on; otherwise fall back to TF-IDF alone.
        if self.backend is not None and emb.backend() != self.backend:
            return pa
        return (pa + self.b.predict_proba(list(X))) / 2

    def predict(self, X):
        import numpy as np

        return self.classes_[np.argmax(self.predict_proba(X), axis=1)]


def _report(y_true, y_pred) -> Dict:
    from sklearn.metrics import confusion_matrix, precision_recall_fscore_support

    p, r, f, s = precision_recall_fscore_support(y_true, y_pred, labels=LABELS, zero_division=0)
    per = {lab: {"precision": round(float(p[i]), 3), "recall": round(float(r[i]), 3), "f1": round(float(f[i]), 3), "support": int(s[i])}
           for i, lab in enumerate(LABELS)}
    return {
        "macro_f1": round(float(f.mean()), 3),
        "accuracy": round(float(sum(a == b for a, b in zip(y_true, y_pred)) / len(y_true)), 3),
        "per_class": per,
        "confusion": confusion_matrix(y_true, y_pred, labels=LABELS).tolist(),
    }


def evaluate(folds: int = 5, include_embeddings: bool = True) -> Dict:
    """Grouped cross-validation (by template) + out-of-distribution challenge set."""
    import numpy as np
    from sklearn.model_selection import GroupKFold

    X, y, g = build_dataset()
    X, y, g = np.array(X, dtype=object), np.array(y), np.array(g)
    models = {"rules": None, "tfidf_lr": make_tfidf_model}
    if include_embeddings:
        models["minilm_lr"] = EmbeddingLR
        models["ensemble"] = SoftVoteEnsemble

    cv: Dict[str, Dict] = {}
    for name, factory in models.items():
        f1s, preds_all, true_all = [], [], []
        for tr, te in GroupKFold(n_splits=folds).split(X, y, g):
            if factory is None:
                pred = [rules_predict(t) for t in X[te]]
            else:
                m = factory().fit(list(X[tr]), y[tr])
                pred = list(m.predict(list(X[te])))
            rep = _report(list(y[te]), pred)
            f1s.append(rep["macro_f1"])
            preds_all += pred
            true_all += list(y[te])
        overall = _report(true_all, preds_all)
        cv[name] = {"macro_f1_mean": round(float(np.mean(f1s)), 3), "macro_f1_sd": round(float(np.std(f1s)), 3),
                    "pooled": overall}

    cx = [t for t, _ in CHALLENGE]
    cy = [lab for _, lab in CHALLENGE]
    challenge: Dict[str, Dict] = {}
    errors: Dict[str, List] = {}
    for name, factory in models.items():
        if factory is None:
            pred = [rules_predict(t) for t in cx]
        else:
            m = factory().fit(list(X), list(y))
            pred = list(m.predict(cx))
        challenge[name] = _report(cy, pred)
        errors[name] = [{"text": t, "true": a, "pred": b} for t, a, b in zip(cx, cy, pred) if a != b]

    return {
        "dataset": {"n": int(len(X)), "templates": int(len(set(g))), "by_class": {lab: int((y == lab).sum()) for lab in LABELS},
                    "challenge_n": len(CHALLENGE)},
        "grouped_cv": cv,
        "challenge": challenge,
        "challenge_errors": errors,
    }


# --- Production model ----------------------------------------------------------
_MODEL_PATH = os.path.join(os.path.dirname(__file__), "models", "safety_nlp.joblib")
_model = None


def train_and_save(path: str = _MODEL_PATH):
    import joblib

    X, y, _ = build_dataset()
    # Chosen by grouped CV (ensemble 0.75 > TF-IDF 0.74 > MiniLM 0.65). The
    # challenge set is never trained on, so its score stays an honest estimate.
    m = SoftVoteEnsemble().fit(X, y)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    joblib.dump(m, path)
    return m


def get_model():
    global _model
    if _model is None:
        if os.path.exists(_MODEL_PATH):
            import joblib

            _model = joblib.load(_MODEL_PATH)
        else:
            _model = train_and_save()
    return _model


def predict(text: str) -> Dict[str, float]:
    m = get_model()
    probs = m.predict_proba([text])[0]
    return {c: round(float(p), 3) for c, p in zip(m.classes_, probs)}


def is_anti_dowry(text: str) -> bool:
    return bool(_ANTI.search(text or ""))
