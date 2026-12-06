"""Money Map (Phase 15C) — "when could we comfortably marry?"

Cost is the most-cited reason Indians delay marriage, and big-wedding norms
make it worse (WedMeGood's 2025-26 user survey: avg ≈ ₹39.5 lakh; Jefferies
estimates ≈ ₹12 lakh nationally — defaults below sit between and are editable).

A MONTE CARLO simulation (4,000 futures, monthly steps, up to 6 years):
  savings_{m+1} = savings_m·(1 + r_m) + income_m − expenses_m − shocks_m
with uncertainty in investment returns, annual raises, job loss (income → 0
for 2–6 months) and emergency expenses (log-normal). "Ready" means savings
cover the wedding (inflating 6%/yr) + an emergency fund + first-home setup.

Outputs: probability of being ready by a target month, median / p10 / p90
months to ready, a savings fan chart, and SENSITIVITY LEVERS — re-simulating
with one change at a time (smaller wedding, fewer guests, 10% lower spending…)
to show which decision brings the date closest.

Dowry is never modelled: it's illegal (Dowry Prohibition Act, 1961) and not a
cost a couple should plan for. Voluntary family gifts are a separate input.
This is planning support, not financial advice.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Dict, List, Optional

# Wedding cost model: fixed costs + per-guest costs (₹). Editable by the user.
WEDDING_STYLES: Dict[str, Dict] = {
    "court": {"label": "Court marriage + small lunch", "fixed": 25_000, "per_guest": 1_200, "guests": 25},
    "small": {"label": "Small & intimate", "fixed": 1_50_000, "per_guest": 2_000, "guests": 75},
    "traditional": {"label": "Traditional", "fixed": 5_00_000, "per_guest": 2_500, "guests": 300},
    "destination": {"label": "Destination", "fixed": 15_00_000, "per_guest": 8_000, "guests": 150},
}

N_PATHS = 4000
HORIZON = 72  # months


@dataclass
class Person:
    income: float                 # monthly take-home (₹)
    expenses: float               # monthly spend incl. rent share & EMIs (₹)
    savings: float = 0.0          # current savings (₹)


@dataclass
class Plan:
    people: List[Person]
    style: str = "small"
    guests: Optional[int] = None
    wedding_cost: Optional[float] = None     # overrides the style model
    family_gift: float = 0.0                 # voluntary, NOT dowry
    emergency_months: int = 6
    setup_cost: float = 1_50_000             # moving / first-home setup
    target_month: int = 18
    annual_return: float = 0.065             # e.g. FD / debt-fund-like
    return_vol: float = 0.04
    annual_raise: float = 0.07
    wedding_inflation: float = 0.06
    job_loss_monthly: float = 0.004          # per person per month
    emergency_monthly: float = 0.01          # chance of an unplanned expense
    seed: int = 42
    meta: Dict = field(default_factory=dict)


def wedding_cost(plan: Plan) -> float:
    if plan.wedding_cost is not None:
        return float(plan.wedding_cost)
    s = WEDDING_STYLES.get(plan.style, WEDDING_STYLES["small"])
    guests = plan.guests if plan.guests is not None else s["guests"]
    return float(s["fixed"] + s["per_guest"] * guests)


def simulate(plan: Plan, keep_paths: bool = True) -> Dict:
    import numpy as np

    rng = np.random.default_rng(plan.seed)
    P, M = N_PATHS, HORIZON
    k = len(plan.people)
    income0 = np.array([p.income for p in plan.people], float)
    expenses = float(sum(p.expenses for p in plan.people))
    savings = np.full(P, float(sum(p.savings for p in plan.people)) + plan.family_gift)

    wcost = wedding_cost(plan)
    target_base = wcost + plan.emergency_months * expenses + plan.setup_cost

    # Monthly investment returns (normal approximation of annual mean/vol).
    mu_m = (1 + plan.annual_return) ** (1 / 12) - 1
    sd_m = plan.return_vol / np.sqrt(12)
    returns = rng.normal(mu_m, sd_m, (P, M))

    # Job loss: each person independently; an episode lasts 2–6 months.
    unemployed_left = np.zeros((P, k), int)
    income = np.tile(income0, (P, 1))
    ready_month = np.full(P, -1)
    traj = np.zeros((P, M + 1))
    traj[:, 0] = savings
    targets = np.zeros(M + 1)
    targets[0] = target_base

    for m in range(1, M + 1):
        if m % 12 == 0:  # annual raise with spread
            income *= 1 + rng.normal(plan.annual_raise, 0.03, (P, k)).clip(-0.05, 0.25)
        new_loss = (rng.random((P, k)) < plan.job_loss_monthly) & (unemployed_left == 0)
        unemployed_left[new_loss] = rng.integers(2, 7, new_loss.sum())
        earning = (unemployed_left == 0)
        month_income = (income * earning).sum(axis=1)
        unemployed_left = np.maximum(unemployed_left - 1, 0)

        shock = np.where(rng.random(P) < plan.emergency_monthly,
                         rng.lognormal(np.log(40_000), 0.6, P), 0.0)
        savings = savings * (1 + returns[:, m - 1]) + month_income - expenses - shock
        savings = np.maximum(savings, -5_00_000)  # debt floor; keeps paths sane
        traj[:, m] = savings

        target = wcost * (1 + plan.wedding_inflation) ** (m / 12) + plan.emergency_months * expenses + plan.setup_cost
        targets[m] = target
        newly = (ready_month < 0) & (savings >= target)
        ready_month[newly] = m

    ready_now = traj[:, 0] >= targets[0]
    ready_month[ready_now] = 0
    reached = ready_month >= 0
    months = np.where(reached, ready_month, M + 1)

    def pct(q):
        v = float(np.percentile(months, q))
        return None if v > M else int(round(v))

    out = {
        "wedding_cost": round(wcost),
        "target_today": round(target_base),
        "monthly_surplus": round(float(income0.sum() - expenses)),
        "p_ready_by_target": round(float((months <= plan.target_month).mean()), 3),
        "p_ready_within_horizon": round(float(reached.mean()), 3),
        "median_months": pct(50),
        "p10_months": pct(10),
        "p90_months": pct(90),
        "target_month": plan.target_month,
        "horizon": M,
    }
    if keep_paths:
        step = 3
        out["fan"] = [
            {
                "month": m,
                "p10": round(float(np.percentile(traj[:, m], 10))),
                "p50": round(float(np.percentile(traj[:, m], 50))),
                "p90": round(float(np.percentile(traj[:, m], 90))),
                "target": round(float(targets[m])),
            }
            for m in range(0, M + 1, step)
        ]
    return out


def levers(plan: Plan) -> List[Dict]:
    """Sensitivity analysis: one change at a time vs the base plan."""
    base = simulate(plan, keep_paths=False)
    scenarios: List[tuple] = []
    order = list(WEDDING_STYLES)
    if plan.wedding_cost is None and plan.style in order and order.index(plan.style) > 0:
        smaller = order[order.index(plan.style) - 1]
        scenarios.append((f"Choose a {WEDDING_STYLES[smaller]['label'].lower()} wedding", replace(plan, style=smaller, guests=None)))
    if plan.wedding_cost is None:
        g = plan.guests if plan.guests is not None else WEDDING_STYLES.get(plan.style, WEDDING_STYLES["small"])["guests"]
        if g >= 40:
            scenarios.append((f"Invite {g // 2} guests instead of {g}", replace(plan, guests=g // 2)))
    scenarios.append(("Spend 10% less each month", replace(plan, people=[replace(p, expenses=p.expenses * 0.9) for p in plan.people])))
    scenarios.append(("Keep a 3-month (not 6-month) emergency fund", replace(plan, emergency_months=3)))
    scenarios.append(("Earn 10% more (raise / side income)", replace(plan, people=[replace(p, income=p.income * 1.1) for p in plan.people])))

    out = []
    for label, alt in scenarios:
        r = simulate(alt, keep_paths=False)
        bm, am = base["median_months"], r["median_months"]
        saved = (bm - am) if (bm is not None and am is not None) else None
        out.append({
            "change": label,
            "median_months": am,
            "months_sooner": saved,
            "p_ready_by_target": r["p_ready_by_target"],
            "delta_p": round(r["p_ready_by_target"] - base["p_ready_by_target"], 3),
        })
    out.sort(key=lambda x: (-(x["months_sooner"] or -999), -x["delta_p"]))
    return out


def contribution_split(people: List[Person], total: float) -> Dict:
    """Two fairness rules for sharing the wedding fund between partners."""
    incomes = [max(p.income, 0.0) for p in people]
    tot = sum(incomes) or 1.0
    return {
        "equal": [round(total / len(people)) for _ in people],
        "proportional_to_income": [round(total * i / tot) for i in incomes],
    }


def plan_from_dict(d: Dict) -> Plan:
    people = [Person(float(p.get("income", 0)), float(p.get("expenses", 0)), float(p.get("savings", 0)))
              for p in d.get("people", [])][:2]
    if not people:
        raise ValueError("at least one person is required")
    allowed = {f for f in Plan.__dataclass_fields__ if f not in ("people", "meta")}
    kwargs = {k: v for k, v in d.items() if k in allowed and v is not None}
    for k in ("guests", "emergency_months", "target_month", "seed"):
        if k in kwargs:
            kwargs[k] = int(kwargs[k])
    plan = Plan(people=people, **kwargs)
    plan.target_month = max(1, min(plan.target_month, HORIZON))
    return plan


def run(d: Dict) -> Dict:
    plan = plan_from_dict(d)
    result = simulate(plan)
    result["levers"] = levers(plan)
    result["style_label"] = WEDDING_STYLES.get(plan.style, {}).get("label")
    if len(plan.people) == 2:
        result["split"] = contribution_split(plan.people, result["wedding_cost"])
    return result
