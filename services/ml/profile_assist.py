"""AI profile helper (CLAUDE F17).

Takes a user's structured answers and suggests an improved bio + a few tips.
NEVER auto-posts — the web app shows the suggestion for the user to edit first.

Uses the LLM wrapper when available, with a deterministic template fallback so
the feature works with no provider configured (important for an offline demo).
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

import llm

MAX_BIO_CHARS = 600


class ProfileAssistRequest(BaseModel):
    display_name: Optional[str] = None
    current_bio: Optional[str] = Field(default=None, max_length=2000)
    interests: List[str] = Field(default_factory=list)
    city: Optional[str] = None
    profession: Optional[str] = None
    relationship_intent: Optional[str] = None
    values: List[str] = Field(default_factory=list)  # e.g. ["family", "travel"]


class ProfileAssistResponse(BaseModel):
    improved_bio: str
    tips: List[str]
    source: str  # "llm" or "fallback"


_SYSTEM = (
    "You are a warm, respectful writing assistant for an inclusive matchmaking "
    "app. You help people write an authentic, specific first-person bio. "
    "Avoid clichés, avoid anything about caste, religion, or appearance unless "
    "the user explicitly provided it. Keep it under 600 characters. "
    "Return ONLY the bio text, no preamble."
)


def _user_prompt(req: ProfileAssistRequest) -> str:
    lines = ["Write a friendly, specific dating/matrimony bio in the first person."]
    if req.display_name:
        lines.append(f"Name: {req.display_name}")
    if req.profession:
        lines.append(f"Work: {req.profession}")
    if req.city:
        lines.append(f"City: {req.city}")
    if req.relationship_intent:
        lines.append(f"Looking for: {req.relationship_intent.replace('_', ' ')}")
    if req.interests:
        lines.append(f"Interests: {', '.join(req.interests[:8])}")
    if req.values:
        lines.append(f"Values: {', '.join(req.values[:6])}")
    if req.current_bio:
        lines.append(f"Their current draft: {req.current_bio}")
    return "\n".join(lines)


def fallback_bio(req: ProfileAssistRequest) -> str:
    """Deterministic, no-network bio built from the user's own inputs."""
    parts: List[str] = []
    opener = f"Hi, I'm {req.display_name}." if req.display_name else "Hi there."
    parts.append(opener)

    if req.profession and req.city:
        parts.append(f"I work in {req.profession} and I'm based in {req.city}.")
    elif req.profession:
        parts.append(f"I work in {req.profession}.")
    elif req.city:
        parts.append(f"I'm based in {req.city}.")

    if req.interests:
        top = req.interests[:3]
        if len(top) == 1:
            parts.append(f"Outside work, I'm really into {top[0]}.")
        else:
            parts.append(
                "Outside work, I'm into "
                + ", ".join(top[:-1])
                + f" and {top[-1]}."
            )

    if req.values:
        parts.append(f"What matters to me: {', '.join(req.values[:3])}.")

    if req.relationship_intent:
        intent = req.relationship_intent.replace("_", " ")
        parts.append(f"I'm here looking for {intent}, at my own pace.")

    bio = " ".join(parts).strip()
    return bio[:MAX_BIO_CHARS]


def _fallback_tips(req: ProfileAssistRequest) -> List[str]:
    tips = [
        "Add one specific detail (a recent trip, a dish you make, a book you loved).",
        "Swap any generic phrase for something only you would say.",
    ]
    if not req.interests:
        tips.append("List 3–5 interests so matches have something to open with.")
    else:
        tips.append("End with a light question to make it easy to reply.")
    return tips[:3]


def suggest(req: ProfileAssistRequest) -> ProfileAssistResponse:
    """Try the LLM; fall back to the template on any failure."""
    try:
        text = llm.generate(_SYSTEM, _user_prompt(req), max_tokens=320)
        if text:
            return ProfileAssistResponse(
                improved_bio=text[:MAX_BIO_CHARS],
                tips=_fallback_tips(req),
                source="llm",
            )
    except llm.LLMUnavailable:
        pass
    return ProfileAssistResponse(
        improved_bio=fallback_bio(req),
        tips=_fallback_tips(req),
        source="fallback",
    )
