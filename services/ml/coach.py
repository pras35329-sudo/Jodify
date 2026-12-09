"""Together Course + soft start-up coach (Phase 15B).

Fear of choosing the wrong partner / of divorce is a top reason people delay
marriage. The strongest evidence-based response is PREMARITAL EDUCATION:
Stanley, Amato, Johnson & Markman (2006, J. Family Psychology; n≈3,000) found
premarital education associated with ~30% lower odds of divorce and higher
satisfaction (a survey correlation — couples who choose it may differ — which
is exactly why the Readiness Lab measures our own effect).

* MODULES — seven short modules modelled on PREP (Markman, Stanley & Blumberg)
  and Gottman's research. Each partner answers a private reflection; answers
  are revealed side by side only after BOTH submit ("blind reveal", so neither
  anchors on the other); an AI facilitator then summarises alignment,
  differences and a structured conversation using the module's skill.

* FOUR HORSEMEN — Gottman's predictors of relationship breakdown: criticism,
  contempt, defensiveness, stonewalling. A TF-IDF + logistic-regression
  classifier (word + character n-grams, English + Hinglish) flags them in a
  draft message, and the coach suggests the research "antidote" — e.g. a
  gentle start-up ("I feel … about … I need …") instead of criticism.
"""

from __future__ import annotations

import os
import re
from typing import Dict, List, Optional, Tuple

import llm

MODULES: List[Dict] = [
    {
        "id": "communication",
        "title": "Talking so you're both heard",
        "skill": "Speaker–Listener technique (PREP)",
        "minutes": 10,
        "lesson": [
            "Most couples don't fight about money or in-laws — they fight about not feeling heard.",
            "PREP's Speaker–Listener technique slows a hard talk down: one person holds 'the floor' and speaks in short 'I' statements; the other paraphrases back what they heard — without arguing — until the speaker says 'yes, that's it'. Then you switch.",
            "The goal isn't to solve the problem in the first round. It's for both people to feel understood first.",
        ],
        "questions": [
            {"id": "heard", "type": "scale", "text": "When I raise something hard, I usually feel heard.", "low": "Rarely", "high": "Almost always"},
            {"id": "style", "type": "choice", "text": "In a hard conversation, I tend to…",
             "options": ["Need time before talking", "Want to talk it out right away", "Avoid it if I can", "Get heated, then cool down fast"]},
            {"id": "need", "type": "text", "text": "One thing that helps me feel listened to is…"},
        ],
    },
    {
        "id": "conflict",
        "title": "Fighting fair",
        "skill": "Gottman's Four Horsemen & their antidotes",
        "minutes": 12,
        "lesson": [
            "Gottman's research found four patterns that predict relationships breaking down: criticism, contempt, defensiveness and stonewalling.",
            "Each has an antidote: a gentle start-up instead of criticism; appreciation instead of contempt; taking responsibility instead of defensiveness; a 20-minute break to calm down instead of stonewalling.",
            "Conflict isn't the problem — how you repair matters more. Couples who make and accept 'repair attempts' (a joke, a touch, 'let's start over') do well even when they argue.",
        ],
        "questions": [
            {"id": "horseman", "type": "choice", "text": "Under stress, the pattern I slip into most is…",
             "options": ["Criticism", "Contempt / sarcasm", "Defensiveness", "Shutting down (stonewalling)", "None of these, mostly"]},
            {"id": "repair", "type": "text", "text": "A repair attempt that would work on me is…"},
            {"id": "break", "type": "scale", "text": "I'm comfortable taking a 20-minute break mid-argument and coming back.", "low": "Not at all", "high": "Completely"},
        ],
    },
    {
        "id": "money",
        "title": "Money without fights",
        "skill": "Shared financial values (PREPARE/ENRICH)",
        "minutes": 10,
        "lesson": [
            "Money conflicts are usually value conflicts: security vs. freedom, today vs. tomorrow, my family vs. our family.",
            "Talk about the meaning before the numbers: what does money mean to each of you? Then agree the mechanics — joint, separate or hybrid accounts, a spending threshold to discuss first, and how you'll handle debts and family support.",
            "Dowry has no place here: it's illegal under the Dowry Prohibition Act, 1961. A wedding you can afford is a better start than one you're still paying for.",
        ],
        "questions": [
            {"id": "means", "type": "choice", "text": "Money mostly means to me…",
             "options": ["Security", "Freedom", "Enjoying life now", "Helping my family", "Status / achievement"]},
            {"id": "threshold", "type": "choice", "text": "A purchase we should discuss first is anything over…",
             "options": ["₹2,000", "₹10,000", "₹50,000", "₹1 lakh+"]},
            {"id": "family_support", "type": "text", "text": "How much do I expect to support my parents financially, and when?"},
        ],
    },
    {
        "id": "family",
        "title": "Two families, one home",
        "skill": "Boundaries with warmth",
        "minutes": 10,
        "lesson": [
            "In India, marriage joins families — which is a strength, and a common source of strain.",
            "Healthy couples act as a team: each partner handles conversations with their own family, decisions are made by the couple first, and boundaries are kind but clear.",
            "Agree early: how often you'll visit, where festivals happen, how decisions involving parents are made, and how you'll care for ageing parents on both sides.",
        ],
        "questions": [
            {"id": "closeness", "type": "scale", "text": "I want our daily life to be closely involved with our families.", "low": "Very independent", "high": "Very involved"},
            {"id": "festivals", "type": "choice", "text": "Festivals should mostly be…",
             "options": ["Alternate between families", "With my family", "With their family", "Our own, then visit both", "Decide each year"]},
            {"id": "boundary", "type": "text", "text": "A boundary that matters to me with family is…"},
        ],
    },
    {
        "id": "roles",
        "title": "Roles, careers & the mental load",
        "skill": "Fair division of work",
        "minutes": 10,
        "lesson": [
            "Fear of unequal roles is one of the biggest reasons women in particular delay marriage.",
            "It's not only who does the chores — it's the 'mental load': remembering, planning and noticing what needs doing.",
            "Agree how you'll protect both careers, what happens if one of you relocates, and review the split every few months — it should change as life does.",
        ],
        "questions": [
            {"id": "split", "type": "choice", "text": "Household work should be…",
             "options": ["Split equally", "By who prefers what", "Mostly outsourced", "Depends on work hours"]},
            {"id": "career_priority", "type": "choice", "text": "If only one career can move cities, we should…",
             "options": ["Take turns", "Go for the bigger opportunity", "Stay — both careers matter equally", "Decide case by case"]},
            {"id": "load", "type": "text", "text": "The task I most want to share fairly is…"},
        ],
    },
    {
        "id": "kids_future",
        "title": "Kids & the life ahead",
        "skill": "Talking about the big picture",
        "minutes": 8,
        "lesson": [
            "Whether, when and how to have children is one of the few true dealbreakers — and being childfree is a valid choice.",
            "Beyond yes/no: timing, parenting values, education, religion, and who steps back from work, if anyone.",
            "If you're unsure, say so. 'I don't know yet' is far better than a yes you don't mean.",
        ],
        "questions": [
            {"id": "kids", "type": "choice", "text": "Kids, for me, are…",
             "options": ["A definite yes", "Probably yes", "Unsure", "Probably not", "Definitely not"]},
            {"id": "when", "type": "choice", "text": "If yes, ideally…",
             "options": ["Within 2 years", "In 2–4 years", "In 5+ years", "Not applicable"]},
            {"id": "value", "type": "text", "text": "One value I'd want to pass on (to children or the people around us) is…"},
        ],
    },
    {
        "id": "expectations",
        "title": "Hidden expectations",
        "skill": "Making the unspoken spoken (PREP)",
        "minutes": 8,
        "lesson": [
            "PREP's research shows many conflicts come from expectations we never said out loud — and sometimes didn't know we had.",
            "They come from our families, films and friends: what a husband/wife/partner 'does', how weekends look, what love looks like.",
            "Naming them doesn't mean you must agree. It means no one is surprised later.",
        ],
        "questions": [
            {"id": "love_signal", "type": "choice", "text": "I feel most loved when my partner…",
             "options": ["Spends focused time with me", "Says it in words", "Helps without being asked", "Gives thoughtful gifts", "Physical affection"]},
            {"id": "weekend", "type": "choice", "text": "A good weekend is mostly…",
             "options": ["Out with friends / family", "Quiet at home", "Travel / adventure", "Catching up on work & chores"]},
            {"id": "unspoken", "type": "text", "text": "An expectation I've never really said out loud is…"},
        ],
    },
]

MODULE_BY_ID = {m["id"]: m for m in MODULES}


# --- Facilitation -------------------------------------------------------------
def _compare(module: Dict, a: Dict, b: Dict) -> Tuple[List[str], List[str]]:
    aligned, differ = [], []
    for q in module["questions"]:
        va, vb = a.get(q["id"]), b.get(q["id"])
        if va in (None, "") or vb in (None, ""):
            continue
        if q["type"] == "scale":
            gap = abs(float(va) - float(vb))
            (aligned if gap <= 1 else differ).append(f"{q['text']} (you: {va}/5, them: {vb}/5)")
        elif q["type"] == "choice":
            (aligned if va == vb else differ).append(f"{q['text']} — {va} / {vb}")
    return aligned, differ


def facilitate(module_id: str, a: Dict, b: Dict, name_a: str = "You", name_b: str = "Your partner", use_llm: bool = True) -> Dict:
    """Turn two private reflections into a guided conversation."""
    module = MODULE_BY_ID[module_id]
    aligned, differ = _compare(module, a, b)
    texts = [(q["text"], a.get(q["id"]), b.get(q["id"])) for q in module["questions"] if q["type"] == "text"]

    fallback = {
        "aligned": aligned or ["You both took this seriously — that's the foundation."],
        "explore": differ or ["Your answers are close. Talk about *why* — the reasons often differ even when the answers match."],
        "prompts": [
            f"Using the {module['skill']}: {name_a}, share what your answer to “{t}” means to you. {name_b}, paraphrase it back before replying."
            for t, _, _ in texts
        ][:2] + ["What's one small thing each of you could do this week to act on what you learned?"],
        "practice": f"This week, practise the {module['skill']} once, on a low-stakes topic first.",
        "source": "fallback",
    }
    if not use_llm:
        return fallback

    system = (
        "You are a warm, evidence-based premarital-education facilitator (PREP and Gottman methods) "
        "for an Indian couple. Be concise, specific to their answers, non-judgemental, never take sides, "
        "never diagnose. Respect that being childfree, career-first or independent are valid. "
        "Return exactly four sections with these headings on their own lines: "
        "ALIGNED:, EXPLORE:, PROMPTS:, PRACTICE:. Use '- ' bullets; at most 3 bullets per section; "
        "PRACTICE is one sentence."
    )
    user = (
        f"Module: {module['title']} — skill: {module['skill']}.\n"
        f"Structured answers that match: {aligned}\nStructured answers that differ: {differ}\n"
        + "\n".join(f"Q: {t}\n{name_a}: {va}\n{name_b}: {vb}" for t, va, vb in texts)
    )
    try:
        text = llm.generate(system, user, max_tokens=420)
    except llm.LLMUnavailable:
        return fallback

    sections: Dict[str, List[str]] = {"ALIGNED": [], "EXPLORE": [], "PROMPTS": [], "PRACTICE": []}
    current: Optional[str] = None
    for line in text.splitlines():
        s = line.strip().strip("*").strip()
        head = s.rstrip(":").upper()
        if head in sections:
            current = head
            continue
        if current and s:
            sections[current].append(s.lstrip("-•* ").strip())
    if not (sections["ALIGNED"] or sections["EXPLORE"]) or not sections["PROMPTS"]:
        return fallback
    return {
        "aligned": sections["ALIGNED"][:3],
        "explore": sections["EXPLORE"][:3],
        "prompts": sections["PROMPTS"][:3],
        "practice": " ".join(sections["PRACTICE"])[:300] or fallback["practice"],
        "source": "llm",
    }


# --- Four Horsemen classifier ----------------------------------------------------
HORSEMEN = ["criticism", "contempt", "defensiveness", "stonewalling", "gentle"]

ANTIDOTES = {
    "criticism": ("Gentle start-up", "Describe the situation and your feeling, then ask for what you need — e.g. “I feel … when … Could we …?”"),
    "contempt": ("Build appreciation", "Contempt (mockery, eye-rolling, superiority) is Gottman's strongest predictor of breakdown. Say what's bothering you without the put-down — and name something you value in them."),
    "defensiveness": ("Take responsibility", "Even partial: “You're right that I forgot — I'm sorry. Here's what I'll do.”"),
    "stonewalling": ("Self-soothe, then return", "If you're flooded, say “I need 20 minutes to calm down, then I want to finish this” — and come back."),
}

_SEED = {
    "criticism": [
        "you always forget everything I ask", "you never help around the house", "why are you so lazy",
        "you never listen to me", "you always make everything about yourself", "you are so careless with money",
        "what is wrong with you", "you never think about my feelings", "you're always late, every single time",
        "you never call when you say you will", "tum hamesha late aate ho", "tum kabhi meri baat nahi sunte",
        "you always put your parents first", "you never plan anything", "you're so selfish",
        "you always leave your stuff everywhere", "you can't do anything right", "you never make time for us",
    ],
    "contempt": [
        "wow, great job, as usual", "you're pathetic", "only an idiot would do that", "oh please, like you would know",
        "you're such a child", "seriously, how stupid can you be", "whatever, you're a joke", "lol you think you're so smart",
        "I can't believe I'm with someone like you", "tumse kuch nahi hoga", "kitne bewakoof ho tum",
        "my ex would never be this useless", "you disgust me", "nice try, genius", "you're a waste of my time",
        "spare me your drama", "ugh, you're embarrassing",
    ],
    "defensiveness": [
        "it's not my fault", "well you started it", "I was busy, what was I supposed to do", "you do the same thing",
        "don't blame me for this", "that's not what happened at all", "I didn't do anything wrong", "at least I tried, unlike you",
        "meri galti nahi hai", "tumne bhi to yahi kiya tha", "why is it always me", "I had a good reason",
        "you're overreacting, it's not a big deal", "I only did it because you did", "stop attacking me",
    ],
    "stonewalling": [
        "whatever", "fine", "I don't want to talk about this", "k", "do whatever you want", "I'm done", "leave me alone",
        "not now", "mujhe baat nahi karni", "jo karna hai karo", "I'm not discussing this", "talk to the hand", "forget it",
        "ok.", "nothing", "I have nothing to say",
    ],
    "gentle": [
        "I felt hurt when the plans were cancelled, can we talk about it", "I'm feeling stressed about money, could we look at the budget together",
        "I'd love it if we could plan a weekend together", "I need a little help with the dishes tonight",
        "when you were late I got worried, could you message me next time", "can we find a time to talk about the wedding",
        "I appreciate you listening, it means a lot", "I'm sorry, I see why that upset you", "I need 20 minutes to calm down, then let's finish this",
        "mujhe thoda bura laga, kya hum baat kar sakte hain", "thank you for helping today", "I feel overwhelmed, can we split the tasks",
        "could we visit both families this festival", "I'd like us to decide this together", "how was your day",
        "I miss spending time with you", "let's start over, I said that badly",
    ],
}


def build_dataset() -> Tuple[List[str], List[str]]:
    texts, labels = [], []
    for label, rows in _SEED.items():
        for r in rows:
            texts.append(r)
            labels.append(label)
            texts.append(r.capitalize() + ("!" if label in ("criticism", "contempt") else "."))
            labels.append(label)
    return texts, labels


class ToneModel:
    def __init__(self):
        self.pipeline = None

    def fit(self, texts: List[str], labels: List[str]) -> "ToneModel":
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.linear_model import LogisticRegression
        from sklearn.pipeline import FeatureUnion, make_pipeline

        feats = FeatureUnion([
            ("w", TfidfVectorizer(ngram_range=(1, 2), lowercase=True, sublinear_tf=True)),
            ("c", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), lowercase=True, sublinear_tf=True)),
        ])
        self.pipeline = make_pipeline(feats, LogisticRegression(max_iter=3000, C=4.0, class_weight="balanced"))
        self.pipeline.fit(texts, labels)
        return self

    def predict(self, text: str) -> Dict[str, float]:
        probs = self.pipeline.predict_proba([text])[0]
        return {c: float(p) for c, p in zip(self.pipeline.classes_, probs)}

    def save(self, path: str) -> None:
        import joblib

        os.makedirs(os.path.dirname(path), exist_ok=True)
        joblib.dump(self.pipeline, path)

    @classmethod
    def load(cls, path: str) -> "ToneModel":
        import joblib

        m = cls()
        m.pipeline = joblib.load(path)
        return m


_MODEL_PATH = os.path.join(os.path.dirname(__file__), "models", "tone.joblib")
_model: Optional[ToneModel] = None

# High-precision rules layered on top of the model.
_RULES = {
    "criticism": re.compile(r"\byou\s+(always|never)\b|\btum\s+(hamesha|kabhi)\b", re.I),
    "contempt": re.compile(r"\b(pathetic|idiot|stupid|useless|joke|disgust|bewakoof|loser)\b", re.I),
    "defensiveness": re.compile(r"\b(not my fault|you started it|meri galti nahi|you do the same)\b", re.I),
    "stonewalling": re.compile(r"^\s*(whatever|fine|k|ok\.?|forget it|leave me alone|i'?m done)\s*[.!]*\s*$", re.I),
}


def _get_model() -> ToneModel:
    global _model
    if _model is None:
        if os.path.exists(_MODEL_PATH):
            _model = ToneModel.load(_MODEL_PATH)
        else:
            t, l = build_dataset()
            _model = ToneModel().fit(t, l)
    return _model


_HORSEMEN = ("criticism", "contempt", "defensiveness", "stonewalling")


def _llm_classify(text: str) -> Optional[set]:
    """Classify a draft into Gottman's Four Horsemen with the LLM.

    The small trained model (English-only, tiny dataset) misses plenty of harsh
    messages — "stop being so lazy", "I don't care anymore", or anything in
    Hinglish/Marathi — so the user saw "gentle start-up" with no advice. The LLM
    is far better at this and handles mixed languages. Returns a set of flags, or
    None if no LLM is available (caller then falls back to the model).
    """
    try:
        out = llm.generate(
            "You are a Gottman couples-therapy coach. Decide whether a message a "
            "partner is about to send contains any of the Four Horsemen:\n"
            "- criticism: attacking character, blame, 'you always/never', complaints aimed at the person\n"
            "- contempt: insults, name-calling, mockery, sarcasm, superiority (including slurs in any language)\n"
            "- defensiveness: counter-attacking, making excuses, 'not my fault', 'you started it'\n"
            "- stonewalling: shutting down, withdrawing, dismissive 'whatever', 'I don't care', 'do what you want'\n"
            "The text may be English, Hindi, Marathi or Hinglish (romanized). "
            "Reply with ONLY a JSON array of the labels that clearly apply, e.g. "
            '["criticism"] or ["contempt","defensiveness"]. If the message is a '
            "warm, respectful soft start-up with none of them, reply with [].",
            text,
            max_tokens=40,
            temperature=0.0,
            timeout=6.0,
        )
        import json, re as _re

        m = _re.search(r"\[.*?\]", out, _re.S)
        labels = json.loads(m.group(0)) if m else []
        return {l.strip().lower() for l in labels if isinstance(l, str) and l.strip().lower() in _HORSEMEN}
    except Exception:
        return None


def analyze_tone(text: str, use_llm: bool = True) -> Dict:
    """Detect the Four Horsemen in a draft; return flags + the antidote."""
    probs = _get_model().predict(text)
    flags: set = set()

    # Primary: the LLM (strong, multilingual). Fall back to the trained model +
    # regex rules only when the LLM is unavailable, so detection still works
    # offline — just less sharply.
    llm_flags = _llm_classify(text) if use_llm else None
    if llm_flags is not None:
        flags |= llm_flags
        for h in llm_flags:
            probs[h] = max(probs.get(h, 0.0), 0.8)
    else:
        flags |= {h for h, rx in _RULES.items() if rx.search(text)}
        for h in _HORSEMEN:
            if probs.get(h, 0) >= 0.5:
                flags.add(h)

    # Safety net regardless of the LLM: an EN/HI/MR insult or slur is always
    # contempt — the model and even the LLM can miss romanized abuse.
    try:
        import speech_safety

        if speech_safety.check_wordlist(text)["abusive"]:
            flags.add("contempt")
            probs["contempt"] = max(probs.get("contempt", 0.0), 0.9)
    except Exception:
        pass

    order = sorted(flags, key=lambda h: -probs.get(h, 0))
    return {
        "flags": order,
        "probabilities": {k: round(v, 3) for k, v in probs.items()},
        "antidotes": [{"horseman": h, "name": ANTIDOTES[h][0], "tip": ANTIDOTES[h][1]} for h in order],
        "gentle": not order,
    }


def _template_rewrite(text: str) -> str:
    topic = re.sub(r"\byou\s+(always|never)\s+", "", text.strip().rstrip("!.?"), flags=re.I)
    topic = re.sub(r"\b(why are you so|you are so|you're so)\s+", "", topic, flags=re.I)
    return f"I've been feeling frustrated about this — {topic.lower()}. Could we talk about it and figure out what would work for both of us?"


def rewrite(text: str, use_llm: bool = True) -> Dict:
    """Suggest a gentle start-up version of a harsh message."""
    analysis = analyze_tone(text, use_llm=use_llm)
    if analysis["gentle"]:
        return {**analysis, "suggestion": None, "source": None}
    if use_llm:
        try:
            out = llm.generate(
                "You rewrite a message between romantic partners into Gottman's 'gentle start-up': "
                "start with 'I', describe the situation (not the person), name the feeling, and ask "
                "for a positive need. Keep the sender's language (English/Hinglish) and meaning, "
                "1–2 sentences, warm and natural. Return ONLY the rewritten message.",
                text,
                max_tokens=120,
            )
            out = out.strip().strip('"').strip()
            if out and len(out) < 400:
                return {**analysis, "suggestion": out, "source": "llm"}
        except llm.LLMUnavailable:
            pass
    return {**analysis, "suggestion": _template_rewrite(text), "source": "fallback"}
