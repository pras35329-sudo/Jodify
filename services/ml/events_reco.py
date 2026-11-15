"""Event recommendations (CLAUDE F14).

Ranks upcoming meetups for a user by:
  - city match
  - shared interests with the people already going
  - share of attendees in the user's interest cluster ("people like you are going")

Pure function so it's easy to test; the endpoint supplies the DB data.
"""

from __future__ import annotations

from typing import Dict, List, Optional

W_CITY = 0.40
W_INTEREST = 0.40
W_CLUSTER = 0.20


def _jaccard(a, b) -> float:
    sa, sb = set(a or []), set(b or [])
    u = sa | sb
    return len(sa & sb) / len(u) if u else 0.0


def recommend(
    user_interests: List[str],
    user_city: Optional[str],
    user_cluster: Optional[int],
    events: List[dict],
    attendees_by_event: Dict[str, List[str]],
    interests_by_user: Dict[str, List[str]],
    cluster_by_user: Dict[str, int],
    limit: int = 10,
) -> List[dict]:
    ranked = []
    for ev in events:
        eid = ev["id"]
        attendees = attendees_by_event.get(eid, [])
        reasons: List[str] = []
        score = 0.0

        if user_city and ev.get("city") and ev["city"].lower() == user_city.lower():
            score += W_CITY
            reasons.append(f"in {ev['city']}")

        # Shared interests with attendees (aggregate of their interests).
        attendee_interests: List[str] = []
        for a in attendees:
            attendee_interests += interests_by_user.get(a, [])
        overlap = _jaccard(user_interests, attendee_interests)
        if overlap > 0:
            score += W_INTEREST * overlap
            reasons.append("shared interests with people going")

        # Same-cluster fraction.
        if attendees and user_cluster is not None:
            same = sum(1 for a in attendees if cluster_by_user.get(a) == user_cluster) / len(attendees)
            if same > 0:
                score += W_CLUSTER * same
                if same >= 0.3:
                    reasons.append("people with similar tastes are going")

        # Fall back to the event category matching the user's interests.
        if not reasons and ev.get("category") and ev["category"] in (user_interests or []):
            score += 0.2
            reasons.append("matches your interests")

        ranked.append({
            "event_id": eid,
            "score": round(score, 4),
            "reason": ", ".join(reasons) if reasons else "new in the community",
            "attendee_count": len(attendees),
        })

    ranked.sort(key=lambda r: r["score"], reverse=True)
    return ranked[:limit]
