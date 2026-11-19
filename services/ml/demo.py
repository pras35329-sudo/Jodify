"""Demo personas: synthetic seed profiles that respond like real people.

Why: a matchmaking product can't be tested (or demoed in a viva) by one person
if the other side never acts. Seed profiles are flagged `is_demo`, always
badged "Demo" in the UI, and:

  * react()  — decide whether to like the user back, using the SAME reciprocal
               model that ranks real users: P(demo likes user). The coin flip
               is seeded by the pair, so retrying can't re-roll a "no".
  * reply()  — answer chat messages in character via the LLM wrapper, with
               guardrails (short, kind, no money/contact requests, honest about
               being a demo if asked). Deterministic fallback if no LLM.

Ethics: these are clearly-labelled test fixtures for an academic demo, never
presented as real people.
"""

from __future__ import annotations

import hashlib
import random
import time
from typing import List, Optional

import llm
import matching
from db import service_client

MAX_REPLIES_PER_DAY = 40
REPLY_DELAY_SECONDS = (2.0, 5.0)

_FALLBACK_REPLIES = [
    "Ha, I love that! What got you into it?",
    "That's such a good question. Honestly, I'd say it depends on the day 😄 What about you?",
    "I can relate to that. How do you usually spend your weekends?",
    "That sounds lovely. What's something you're looking forward to this month?",
    "Agreed! I think being on the same page about the small things matters a lot.",
]


def _one(query) -> Optional[dict]:
    """First row or None (supabase-py's maybe_single() returns None, not [] , on no rows)."""
    rows = query.limit(1).execute().data or []
    return rows[0] if rows else None


def _pair_rng(a: str, b: str) -> random.Random:
    seed = int(hashlib.sha256(f"{a}|{b}".encode()).hexdigest()[:12], 16)
    return random.Random(seed)


def like_back_probability(p_demo_likes_user: float) -> float:
    """Map the model's P(like) to a believable like-back rate.

    Real dating apps see low reciprocity, so a mediocre match rarely likes back,
    while a strong one usually does: p_back = clip(1.3·p − 0.15, 0.05, 0.9).
    """
    return max(0.05, min(0.9, 1.3 * p_demo_likes_user - 0.15))


def react(user_id: str, demo_user_id: str) -> dict:
    sb = service_client()
    prof = _one(sb.table("profiles").select("is_demo, display_name").eq("id", demo_user_id))
    if not prof or not prof.get("is_demo"):
        return {"matched": False, "reason": "not a demo profile"}

    liked = _one(sb.table("interactions").select("type").eq("actor_id", user_id).eq("target_id", demo_user_id))
    if not liked or liked.get("type") != "like":
        return {"matched": False, "reason": "user has not liked this profile"}

    models = matching._load_models()
    matching.refresh_interest_idf(sb)
    profiles = matching.load_profiles(sb, [user_id, demo_user_id])
    me, demo = profiles.get(user_id), profiles.get(demo_user_id)
    if not me or not demo:
        return {"matched": False}

    p = matching.p_like(demo, me, models, pop_other=0.0, liked=False)
    p_back = like_back_probability(p)
    if _pair_rng(user_id, demo_user_id).random() >= p_back:
        return {"matched": False, "p_like_back": round(p_back, 3)}

    sb.table("interactions").upsert(
        {"actor_id": demo_user_id, "target_id": user_id, "type": "like"},
        on_conflict="actor_id,target_id",
    ).execute()
    a, b = sorted([user_id, demo_user_id])
    m = sb.table("matches").upsert(
        {"user_a": a, "user_b": b, "status": "mutual"}, on_conflict="user_a,user_b"
    ).execute().data[0]
    conv = sb.table("conversations").upsert({"match_id": m["id"]}, on_conflict="match_id").execute().data[0]

    existing = sb.table("messages").select("id", count="exact").eq("conversation_id", conv["id"]).execute()
    if not existing.count:
        sb.table("messages").insert(
            {"conversation_id": conv["id"], "sender_id": demo_user_id, "body": _opener(demo, me)}
        ).execute()
    return {"matched": True, "conversation_id": conv["id"], "p_like_back": round(p_back, 3)}


def _opener(demo: dict, me: dict) -> str:
    shared = sorted(set(demo.get("interests") or []) & set(me.get("interests") or []))
    name = me.get("display_name") or "there"
    if shared:
        return f"Hi {name}! I saw we both like {shared[0]} — what got you into it?"
    if demo.get("city") and demo.get("city") == me.get("city"):
        return f"Hi {name}! Nice to match with someone else in {demo['city']}. How's your week going?"
    return f"Hi {name}! Your profile made me smile 😊 What does a perfect weekend look like for you?"


def _persona_prompt(demo: dict, other_name: str) -> str:
    bp = demo.get("blueprint") or {}
    plans = ", ".join(f"{k.replace('_', ' ')}: {v}" for k, v in bp.items())
    return (
        f"You are {demo.get('display_name')}, a {demo.get('age')}-year-old "
        f"{demo.get('profession') or 'professional'} from {demo.get('city') or 'India'}, "
        f"chatting on Jodify, a respectful matchmaking app, with {other_name}. "
        f"Your bio: {demo.get('bio') or ''} Interests: {', '.join(demo.get('interests') or [])}. "
        f"Values: {', '.join(demo.get('values') or [])}. "
        f"Life plans: {plans}.\n"
        "Rules: reply in 1–3 short, warm, natural sentences, like a real text message, "
        "often ending with a question. Match the other person's language (English/Hinglish). "
        "Never ask for money, gifts, dowry, phone numbers, addresses or social handles, and "
        "never agree to move off the app. If asked whether you are real or a bot, say honestly "
        "that you are a demo profile used to test the app. Never claim to be a real person."
    )


def reply(conversation_id: str, demo_user_id: str, delay: bool = True) -> dict:
    sb = service_client()
    prof = _one(sb.table("profiles").select("is_demo").eq("id", demo_user_id))
    if not prof or not prof.get("is_demo"):
        return {"replied": False, "reason": "not a demo profile"}

    convo = _one(sb.table("conversations").select("id, status, match:matches(user_a, user_b)").eq("id", conversation_id))
    if not convo or convo.get("status") != "active":
        return {"replied": False, "reason": "conversation closed"}
    match = convo["match"] if isinstance(convo["match"], dict) else convo["match"][0]
    if demo_user_id not in (match["user_a"], match["user_b"]):
        return {"replied": False, "reason": "not a participant"}
    other_id = match["user_b"] if match["user_a"] == demo_user_id else match["user_a"]

    msgs: List[dict] = sb.table("messages").select("sender_id, body, created_at").eq(
        "conversation_id", conversation_id
    ).order("created_at", desc=True).limit(12).execute().data or []
    if not msgs or msgs[0]["sender_id"] == demo_user_id:
        return {"replied": False, "reason": "nothing to answer"}
    sent_today = sum(1 for m in msgs if m["sender_id"] == demo_user_id and m["created_at"][:10] == time.strftime("%Y-%m-%d"))
    if sent_today >= MAX_REPLIES_PER_DAY:
        return {"replied": False, "reason": "daily limit"}

    profiles = matching.load_profiles(sb, [demo_user_id, other_id])
    demo, other = profiles.get(demo_user_id), profiles.get(other_id) or {}
    other_name = other.get("display_name") or "your match"

    history = "\n".join(
        f"{'You' if m['sender_id'] == demo_user_id else other_name}: {m['body']}" for m in reversed(msgs)
    )
    text: Optional[str] = None
    try:
        text = llm.generate(_persona_prompt(demo, other_name), f"Conversation so far:\n{history}\n\nYour reply:", max_tokens=120)
        text = text.strip().strip('"').removeprefix(f"{demo.get('display_name')}:").strip()
    except llm.LLMUnavailable:
        text = None
    if not text:
        text = _pair_rng(conversation_id, str(len(msgs))).choice(_FALLBACK_REPLIES)

    if delay:
        time.sleep(random.uniform(*REPLY_DELAY_SECONDS))  # feels like typing
    sb.table("messages").insert({"conversation_id": conversation_id, "sender_id": demo_user_id, "body": text[:1000]}).execute()
    return {"replied": True, "body": text}
