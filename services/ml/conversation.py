"""Guided conversation prompts (CLAUDE F11).

Stages: Light → Values → Future. We suggest a few opener prompts tailored to the
pair's shared interests, and in the Values stage we draw on Aron et al.'s
"36 Questions That Lead to Love". Uses the LLM when available, with a
deterministic fallback so it always returns something useful.
"""

from __future__ import annotations

from typing import List, Optional

import llm

STAGES = ("light", "values", "future")

# A representative subset of the "36 Questions" (public, widely reproduced),
# surfaced during the Values stage.
THIRTY_SIX_QUESTIONS = [
    "Given the choice of anyone in the world, whom would you want as a dinner guest?",
    "Would you like to be famous? In what way?",
    "What would constitute a 'perfect' day for you?",
    "For what in your life do you feel most grateful?",
    "If you could change anything about the way you were raised, what would it be?",
    "What does friendship mean to you?",
    "What roles do love and affection play in your life?",
    "What is your most treasured memory?",
    "How close and warm is your family? Do you feel your childhood was happier than others'?",
    "How do you feel about your relationship with your mother?",
]

_LIGHT = [
    "What's something small that made you smile this week?",
    "Coffee, chai, or neither — and the story behind it?",
    "What's a place in your city you'd take someone on a first outing?",
]
_FUTURE = [
    "Where do you picture yourself living a few years from now?",
    "What does a good, ordinary weekend together look like to you?",
    "What's one thing you'd want to keep doing for yourself even in a partnership?",
]


def _interest_prompt(shared: List[str]) -> Optional[str]:
    if not shared:
        return None
    i = shared[0]
    return f"You both mentioned {i} — how did you get into it?"


def fallback_prompts(stage: str, shared_interests: List[str]) -> List[str]:
    stage = stage if stage in STAGES else "light"
    prompts: List[str] = []
    ip = _interest_prompt(shared_interests)
    if ip:
        prompts.append(ip)
    if stage == "light":
        prompts += _LIGHT
    elif stage == "values":
        prompts += THIRTY_SIX_QUESTIONS[:2]
        prompts.append("What's a value you hope a partner shares with you?")
    else:  # future
        prompts += _FUTURE
    # De-dup, keep order, cap at 5.
    seen, out = set(), []
    for p in prompts:
        if p not in seen:
            seen.add(p)
            out.append(p)
    return out[:5]


def generate_prompts(
    stage: str,
    shared_interests: List[str],
    name_a: Optional[str] = None,
    name_b: Optional[str] = None,
    use_llm: bool = True,
) -> tuple[List[str], str]:
    """Return (prompts, source)."""
    if use_llm:
        try:
            system = (
                "You suggest warm, specific conversation prompts for two people "
                "getting to know each other on an inclusive matchmaking app. "
                f"Current stage: {stage} (light=ice-breakers, values=deeper, "
                "future=life together). Avoid anything about caste, religion, or "
                "looks. Return 4 short prompts, one per line, no numbering."
            )
            user = "Shared interests: " + (", ".join(shared_interests) or "none given")
            text = llm.generate(system, user, max_tokens=160)
            lines = [ln.strip("-• ").strip() for ln in text.splitlines() if ln.strip()]
            if len(lines) >= 3:
                return lines[:5], "llm"
        except llm.LLMUnavailable:
            pass
    return fallback_prompts(stage, shared_interests), "fallback"
