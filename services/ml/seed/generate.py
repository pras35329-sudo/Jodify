"""Synthetic user generator.

Produces realistic, inclusive Jodify profiles with values, Life Blueprints,
questionnaire answers, and template bios. Deterministic for a given seed.

LGBTQ+ representation is targeted at ~15-20% (CLAUDE §8) so matching can be
demonstrated across orientations. Caste is deliberately left mostly blank and
is never required; skin tone is never generated.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np

try:
    from faker import Faker
except ImportError as exc:  # pragma: no cover
    raise SystemExit(
        "The seed package needs extra deps. Install: "
        "pip install -r services/ml/seed/requirements-seed.txt"
    ) from exc

# --- Reference distributions ------------------------------------------------
# Indian cities with a rough tier label (for research + matching demos).
CITIES = [
    ("Mumbai", "metro"), ("Delhi", "metro"), ("Bengaluru", "metro"),
    ("Hyderabad", "metro"), ("Chennai", "metro"), ("Kolkata", "metro"),
    ("Pune", "tier_1"), ("Ahmedabad", "tier_1"), ("Jaipur", "tier_1"),
    ("Lucknow", "tier_1"), ("Kochi", "tier_2"), ("Indore", "tier_2"),
    ("Bhopal", "tier_2"), ("Nagpur", "tier_2"), ("Coimbatore", "tier_2"),
    ("Mysuru", "tier_3"), ("Guwahati", "tier_3"), ("Dehradun", "tier_3"),
]
MOTHER_TONGUES = [
    "Hindi", "Marathi", "Tamil", "Telugu", "Bengali", "Kannada",
    "Malayalam", "Gujarati", "Punjabi", "Odia", "Assamese", "English",
]
PROFESSIONS = [
    "software engineering", "product design", "medicine", "teaching",
    "data science", "architecture", "civil services prep", "marketing",
    "finance", "journalism", "social work", "research", "law",
    "entrepreneurship", "nursing", "graphic design", "civil engineering",
]
INTERESTS = [
    "trekking", "cooking", "indie music", "classical dance", "reading",
    "photography", "cricket", "badminton", "yoga", "cycling", "gaming",
    "painting", "gardening", "travel", "films", "startups", "volunteering",
    "poetry", "coffee", "stand-up comedy", "chess", "running", "birdwatching",
]
VALUES = ["family", "career", "religion", "travel", "social_life", "independence"]
DIETS = ["vegetarian", "non_vegetarian", "vegan", "eggetarian", "jain", "no_preference"]

GENDERS = ["woman", "man", "non_binary", "trans_woman", "trans_man", "genderqueer"]
# Weights: mostly binary, with a meaningful minority (~6%) of other identities.
# Tuned with the non-straight rate below to land total LGBTQ+ representation
# in the ~15-20% band (CLAUDE §8).
GENDER_WEIGHTS = np.array([0.47, 0.47, 0.02, 0.015, 0.015, 0.01])

INTENTS = ["marriage", "life_partnership", "long_term"]
TIMELINES = ["within_1_year", "one_to_three_years", "three_to_five_years", "exploring"]
KIDS = ["want", "childfree", "open", "unsure"]

BP_FIELDS = {
    "career_after_marriage": ["both_work", "flexible", "one_partner_home"],
    "living_arrangement": ["nuclear", "joint", "near_family", "flexible"],
    "chores_split": ["equal", "by_preference", "hire_help"],
    "finances": ["joint", "separate", "hybrid"],
    "relocation": ["yes", "no", "open"],
    "surname_change": ["yes", "no", "either", "not_applicable"],
    "caring_for_parents": ["shared_both_sides", "my_side", "their_side", "discuss"],
}

CONFLICT_STYLES = ["collaborative", "validating", "avoidant", "volatile"]


@dataclass
class SeedUser:
    seed_id: int
    display_name: str
    full_name: str
    date_of_birth: str
    age: int
    gender: str
    pronouns: str
    orientation: str
    interested_in: List[str]
    relationship_intent: str
    marriage_timeline: str
    kids: str
    city: str
    city_tier: str
    mother_tongue: str
    profession: str
    diet: str
    height_cm: int
    interests: List[str]
    values: List[str]
    big5: Dict[str, int]
    blueprint: Dict[str, str]
    financial: Dict[str, object]
    wedding: Dict[str, str]
    conflict: Dict[str, str]
    no_dowry_pledge: bool
    bio: str
    is_lgbtq: bool
    religion: Optional[str] = None
    community: Optional[str] = None
    show_orientation_publicly: bool = False
    discreet_mode: bool = False


def _pronouns_for(gender: str, rng: np.random.Generator) -> str:
    if gender in ("woman", "trans_woman"):
        return "she_her"
    if gender in ("man", "trans_man"):
        return "he_him"
    return "they_them"


def _orientation_and_interest(gender: str, rng: np.random.Generator):
    """Sample orientation, then who they're interested in (gender list).

    ~17% are non-straight overall. interested_in is derived consistently so the
    simulated population actually contains matchable pairs.
    """
    straight = rng.random() > 0.13
    masc = {"man", "trans_man"}
    femme = {"woman", "trans_woman"}

    if straight and gender in masc | femme:
        orientation = "straight"
        interested = ["woman", "trans_woman"] if gender in masc else ["man", "trans_man"]
    else:
        orientation = rng.choice(
            ["gay", "lesbian", "bisexual", "pansexual", "queer", "asexual"],
            p=[0.18, 0.18, 0.30, 0.14, 0.14, 0.06],
        )
        if orientation == "gay":
            interested = ["man", "trans_man"]
        elif orientation == "lesbian":
            interested = ["woman", "trans_woman"]
        elif orientation in ("bisexual", "pansexual", "queer"):
            interested = ["woman", "man", "non_binary", "trans_woman", "trans_man"]
        else:  # asexual — still seeks partnership, broad interest
            interested = ["woman", "man", "non_binary"]
    # A little noise: occasionally broaden interest.
    if rng.random() < 0.08 and "non_binary" not in interested:
        interested = interested + ["non_binary"]
    return str(orientation), sorted(set(interested))


def _bio(u: "SeedUser", rng: np.random.Generator) -> str:
    bits = [f"Hi, I'm {u.display_name}."]
    bits.append(f"I work in {u.profession} and I'm based in {u.city}.")
    picks = rng.choice(u.interests, size=min(3, len(u.interests)), replace=False)
    bits.append("On weekends you'll find me " +
                ", ".join(picks[:-1]) + f" or {picks[-1]}." if len(picks) > 1
                else f"On weekends I love {picks[0]}.")
    bits.append(f"What matters to me: {', '.join(u.values[:2])}.")
    intent = u.relationship_intent.replace("_", " ")
    bits.append(f"Here for {intent}, at my own pace.")
    return " ".join(bits)


def build_user(seed_id: int, rng: np.random.Generator, fake: Faker) -> SeedUser:
    gender = str(rng.choice(GENDERS, p=GENDER_WEIGHTS / GENDER_WEIGHTS.sum()))
    orientation, interested = _orientation_and_interest(gender, rng)

    age = int(rng.integers(21, 45))
    # Approx DOB from age (mid-year to avoid 18-boundary flakiness).
    year = 2026 - age
    dob = f"{year:04d}-{int(rng.integers(1,12)):02d}-{int(rng.integers(1,28)):02d}"

    city, tier = CITIES[int(rng.integers(0, len(CITIES)))]
    interests = sorted(
        set(rng.choice(INTERESTS, size=int(rng.integers(3, 7)), replace=False).tolist())
    )
    values = sorted(
        set(rng.choice(VALUES, size=int(rng.integers(2, 4)), replace=False).tolist())
    )
    big5 = {k: int(rng.integers(1, 6)) for k in
            ["openness", "conscientiousness", "extraversion", "agreeableness", "calmness"]}
    blueprint = {f: str(rng.choice(opts)) for f, opts in BP_FIELDS.items()}
    financial = {
        "spender_saver": int(rng.integers(1, 6)),
        "wedding_budget": str(rng.choice(["low", "medium", "high", "no_preference"])),
        "who_pays_dates": str(rng.choice(["split", "whoever_invites", "me", "partner"])),
    }
    wedding = {"style": str(rng.choice(["court", "small_intimate", "traditional", "no_preference"]))}
    conflict = {
        sc: str(rng.choice(CONFLICT_STYLES, p=[0.4, 0.3, 0.2, 0.1]))
        for sc in ["forgot_plans", "money_disagreement", "in_laws", "stressed_day"]
    }

    is_lgbtq = orientation != "straight" or gender in (
        "non_binary", "trans_woman", "trans_man", "genderqueer")

    name = fake.name()
    u = SeedUser(
        seed_id=seed_id,
        display_name=name.split(" ")[0],
        full_name=name,
        date_of_birth=dob,
        age=age,
        gender=gender,
        pronouns=_pronouns_for(gender, rng),
        orientation=orientation,
        interested_in=interested,
        relationship_intent=str(rng.choice(INTENTS, p=[0.45, 0.35, 0.20])),
        marriage_timeline=str(rng.choice(TIMELINES, p=[0.2, 0.35, 0.25, 0.2])),
        kids=str(rng.choice(KIDS, p=[0.4, 0.15, 0.3, 0.15])),
        city=city,
        city_tier=tier,
        mother_tongue=str(rng.choice(MOTHER_TONGUES)),
        profession=str(rng.choice(PROFESSIONS)),
        diet=str(rng.choice(DIETS)),
        height_cm=int(rng.integers(150, 190)),
        interests=interests,
        values=values,
        big5=big5,
        blueprint=blueprint,
        financial=financial,
        wedding=wedding,
        conflict=conflict,
        no_dowry_pledge=bool(rng.random() < 0.55),
        bio="",
        is_lgbtq=bool(is_lgbtq),
        discreet_mode=bool(is_lgbtq and rng.random() < 0.4),
        show_orientation_publicly=bool(rng.random() < 0.3),
    )
    u.bio = _bio(u, rng)
    return u


def generate_users(n: int, seed: int = 42) -> List[SeedUser]:
    rng = np.random.default_rng(seed)
    fake = Faker("en_IN")
    Faker.seed(seed)
    return [build_user(i, rng, fake) for i in range(n)]


def summarize(users: List[SeedUser]) -> dict:
    n = len(users)
    lgbtq = sum(u.is_lgbtq for u in users)
    genders: Dict[str, int] = {}
    for u in users:
        genders[u.gender] = genders.get(u.gender, 0) + 1
    return {
        "users": n,
        "lgbtq_count": lgbtq,
        "lgbtq_fraction": round(lgbtq / n, 4) if n else 0,
        "gender_distribution": genders,
        "no_dowry_pledge_fraction": round(sum(u.no_dowry_pledge for u in users) / n, 4) if n else 0,
    }


def write_users(users: List[SeedUser], out_dir: str | Path) -> Path:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    path = out / "seed_users.jsonl"
    with path.open("w", encoding="utf-8") as f:
        for u in users:
            f.write(json.dumps(asdict(u), ensure_ascii=False) + "\n")
    return path
