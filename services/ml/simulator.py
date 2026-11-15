"""Future Together Simulator (CLAUDE F1).

Takes two people's Life Blueprint + financial + conflict answers and produces a
grounded, honest preview of life together:
  - a short "realistic month" scenario (LLM, with a template fallback)
  - likely friction points  (computed from their actual mismatches)
  - strengths               (computed from their alignments)
  - 3 discussion questions

The friction/strengths/questions are DETERMINISTIC and grounded in their data —
the LLM only adds narrative colour — so the output is always sensible and never
fabricates agreement. Explicitly framed as a conversation starter, not a
prediction.
"""

from __future__ import annotations

from typing import Dict, List, Optional

import llm
import scoring

DISCLAIMER = "This is a conversation starter, not a prediction. People grow and surprise each other."


def _humanize(value: Optional[str]) -> str:
    return (value or "").replace("_", " ")


def _blueprint_diffs(a: dict, b: dict):
    ba, bb = a.get("blueprint") or {}, b.get("blueprint") or {}
    aligned, mismatched = [], []
    for field, label in scoring.BLUEPRINT_FIELDS.items():
        va, vb = ba.get(field), bb.get(field)
        if not va or not vb:
            continue
        (aligned if va == vb else mismatched).append((field, label, va, vb))
    return aligned, mismatched


def friction_and_strengths(a: dict, b: dict):
    na = a.get("name") or "One of you"
    nb = b.get("name") or "the other"
    aligned, mismatched = _blueprint_diffs(a, b)

    friction: List[Dict] = []
    strengths: List[Dict] = []

    for _f, label, va, vb in mismatched:
        friction.append({
            "area": label,
            "detail": f"{na} leans toward {_humanize(va)}, while {nb} leans toward {_humanize(vb)}.",
        })

    if len(aligned) >= 1:
        strengths.append({
            "area": "Shared expectations",
            "detail": "You already agree on " + ", ".join(l for _f, l, _a, _b in aligned[:3]) + ".",
        })

    # Financial
    fa, fb = a.get("financial") or {}, b.get("financial") or {}
    if "spender_saver" in fa and "spender_saver" in fb:
        diff = abs(fa["spender_saver"] - fb["spender_saver"])
        if diff >= 2:
            friction.append({
                "area": "Money styles",
                "detail": "One of you saves more carefully while the other spends more freely — worth aligning early.",
            })
        elif diff <= 1:
            strengths.append({"area": "Money styles", "detail": "Your saving/spending instincts are close."})
    if fa.get("wedding_budget") and fb.get("wedding_budget"):
        if "no_preference" not in (fa["wedding_budget"], fb["wedding_budget"]) and fa["wedding_budget"] != fb["wedding_budget"]:
            friction.append({"area": "Wedding budget", "detail": "You picture different wedding budgets."})

    # Conflict
    cc = scoring.conflict_compat(a, b)
    if cc < 0.5:
        friction.append({
            "area": "Handling conflict",
            "detail": "Your conflict styles are quite different — you'll want to learn each other's cues.",
        })
    elif cc >= 0.75:
        strengths.append({"area": "Handling conflict", "detail": "You tend to handle disagreements in compatible ways."})

    return friction[:5], strengths[:4]


def discussion_questions(friction: List[Dict]) -> List[str]:
    areas = {f["area"].lower() for f in friction}
    qs: List[str] = []
    if any("money" in x or "budget" in x for x in areas):
        qs.append("How would you want to handle money, savings, and a wedding budget together?")
    if any("conflict" in x for x in areas):
        qs.append("When you disagree, what helps each of you feel heard?")
    if any("parent" in x or "living" in x for x in areas):
        qs.append("What does living near — or with — family look like for each of you?")
    if any("chore" in x for x in areas):
        qs.append("How would you split a normal week of chores and cooking?")
    # Always end with a warm, open one.
    qs.append("What's one thing you each want to protect for yourselves in a partnership?")
    # De-dup, cap at 3.
    out: List[str] = []
    for q in qs:
        if q not in out:
            out.append(q)
    return out[:3]


def _fallback_scenario(a: dict, b: dict, friction: List[Dict]) -> str:
    na = a.get("name") or "You two"
    top = friction[0]["area"].lower() if friction else "everyday life"
    return (
        f"Picture a normal month together: splitting chores and a budget, a festival "
        f"visit with both families, and one bigger decision — maybe a job move. Most "
        f"days go smoothly; the honest conversations show up around {top}. {na} and your "
        f"match clearly care — the point is to talk, not to get it perfect."
    )


def simulate(a: dict, b: dict, use_llm: bool = True) -> dict:
    friction, strengths = friction_and_strengths(a, b)
    questions = discussion_questions(friction)
    scenario, source = _fallback_scenario(a, b, friction), "fallback"

    if use_llm:
        try:
            system = (
                "You write a short, warm, realistic 'month in the life' for two people "
                "considering a life partnership on an inclusive app. 4-5 sentences. "
                "Mention budgeting, a family/festival moment, and one bigger decision. "
                "Be balanced and specific; no caste/religion/looks; not a prediction. "
                "Return only the paragraph."
            )
            facts = _facts(a, b)
            text = llm.generate(system, facts, max_tokens=220)
            if text:
                scenario, source = text.strip(), "llm"
        except llm.LLMUnavailable:
            pass

    return {
        "scenario": scenario,
        "friction_points": friction,
        "strengths": strengths,
        "discussion_questions": questions,
        "disclaimer": DISCLAIMER,
        "source": source,
    }


def _facts(a: dict, b: dict) -> str:
    def line(p, who):
        bp = p.get("blueprint") or {}
        return (
            f"{who}: blueprint " + ", ".join(f"{k}={_humanize(v)}" for k, v in bp.items() if v)
            + f"; spender_saver={ (p.get('financial') or {}).get('spender_saver') }"
        )
    return line(a, a.get("name") or "Person A") + "\n" + line(b, b.get("name") or "Person B")
