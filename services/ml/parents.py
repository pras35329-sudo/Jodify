"""Talk-to-parents AI helper (CLAUDE F8).

Generates respectful talking points for hard family conversations, in English or
Hindi. For the LGBTQ+ topic it leads with safety and an "only if you feel safe"
note. LLM-backed with a deterministic English fallback so it always helps.

This is supportive guidance, not professional or legal advice.
"""

from __future__ import annotations

from typing import Dict, List

import llm

TOPICS = {
    "later_timeline": "wanting to marry later / not being ready yet",
    "intercaste": "an inter-caste relationship",
    "interfaith": "an inter-faith relationship",
    "childfree": "not wanting children",
    "lgbtq": "coming out / an LGBTQ+ relationship",
}

_SAFETY_NOTE = (
    "Your safety comes first. Share only if you feel safe doing so. If there's any "
    "risk to your wellbeing, consider waiting, choosing a safe setting, or talking "
    "to a trusted friend or helpline first."
)

_FALLBACK: Dict[str, Dict[str, List[str]]] = {
    "later_timeline": {
        "points": [
            "Thank them for caring about my future and wanting the best for me.",
            "Explain I want to build a strong foundation (career, stability) before marriage.",
            "Reassure them that wanting to wait isn't rejecting marriage or family.",
            "Suggest a rough, honest timeline so it feels concrete, not open-ended.",
        ],
        "tips": [
            "Pick a calm, private moment — not during an argument.",
            "Use 'I' statements: 'I feel...', 'I need a little time...'.",
        ],
    },
    "intercaste": {
        "points": [
            "Acknowledge their concerns come from love and lived experience.",
            "Share what I value in my partner as a person, with specific examples.",
            "Emphasise shared values and how we'll handle differences together.",
            "Invite them to meet my partner when they're ready.",
        ],
        "tips": ["Give them time to adjust.", "Keep the door open for more conversations."],
    },
    "interfaith": {
        "points": [
            "Reassure them that respect for our families and traditions stays central.",
            "Explain how we plan to honour both backgrounds.",
            "Focus on shared values rather than labels.",
        ],
        "tips": ["Address practical questions (festivals, ceremonies) honestly."],
    },
    "childfree": {
        "points": [
            "Thank them and acknowledge this may be hard to hear.",
            "Explain this is a considered decision about how I want to live.",
            "Reassure them our bond as a family doesn't depend on grandchildren.",
        ],
        "tips": ["Expect to repeat the conversation patiently over time."],
    },
    "lgbtq": {
        "points": [
            "Start from love: 'I'm telling you because you matter to me.'",
            "Share that this is about who I am, not a phase or a choice.",
            "Give them space to react; offer resources for them to learn more.",
        ],
        "tips": [
            "Choose a safe, private setting and have support lined up.",
            "It's okay to come out gradually, or not at all right now.",
        ],
    },
}


def generate(topic: str, language: str = "en", context: str = "", use_llm: bool = True) -> dict:
    topic = topic if topic in TOPICS else "later_timeline"
    safety = _SAFETY_NOTE if topic == "lgbtq" else None

    if use_llm:
        try:
            lang = "Hindi" if language == "hi" else "English"
            system = (
                f"You are a warm, respectful coach helping someone talk to their parents "
                f"about: {TOPICS[topic]}. Write in {lang}. Give 4 short talking points and "
                f"2 practical tips. Be gentle and non-confrontational. "
                + ("Lead with safety and an 'only if you feel safe' note. " if topic == "lgbtq" else "")
                + "Return talking points first (one per line), then a blank line, then tips."
            )
            user = context or f"Topic: {TOPICS[topic]}"
            text = llm.generate(system, user, max_tokens=320)
            if text and len(text.strip()) > 20:
                return {
                    "topic": topic,
                    "language": language,
                    "content": text.strip(),
                    "safety_note": safety,
                    "source": "llm",
                }
        except llm.LLMUnavailable:
            pass

    fb = _FALLBACK[topic]
    return {
        "topic": topic,
        "language": "en",  # fallback is English only
        "talking_points": fb["points"],
        "tips": fb["tips"],
        "safety_note": safety,
        "source": "fallback",
    }
