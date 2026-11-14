// Declarative option lists + types for profiles, identity, preferences,
// questionnaires, and the Life Blueprint. Drives the onboarding forms and the
// profile view so labels stay consistent. Pure data/types — no imports.

export type Option<T extends string = string> = { value: T; label: string };

// --- Identity ---------------------------------------------------------------
export const GENDERS: Option[] = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
  { value: "trans_woman", label: "Trans woman" },
  { value: "trans_man", label: "Trans man" },
  { value: "genderqueer", label: "Genderqueer" },
  { value: "self_describe", label: "Prefer to self-describe" },
];

export const PRONOUNS: Option[] = [
  { value: "she_her", label: "she/her" },
  { value: "he_him", label: "he/him" },
  { value: "they_them", label: "they/them" },
  { value: "custom", label: "Custom" },
];

export const ORIENTATIONS: Option[] = [
  { value: "straight", label: "Straight" },
  { value: "gay", label: "Gay" },
  { value: "lesbian", label: "Lesbian" },
  { value: "bisexual", label: "Bisexual" },
  { value: "pansexual", label: "Pansexual" },
  { value: "asexual", label: "Asexual" },
  { value: "queer", label: "Queer" },
  { value: "self_describe", label: "Prefer to self-describe" },
];

export const INTENTS: Option[] = [
  { value: "marriage", label: "Marriage" },
  { value: "life_partnership", label: "Life partnership" },
  { value: "long_term", label: "Long-term relationship" },
];

export const TIMELINES: Option[] = [
  { value: "within_1_year", label: "Within a year" },
  { value: "one_to_three_years", label: "1–3 years" },
  { value: "three_to_five_years", label: "3–5 years" },
  { value: "exploring", label: "Just exploring" },
];

export const KIDS: Option[] = [
  { value: "want", label: "Want kids" },
  { value: "childfree", label: "Don't want kids (childfree)" },
  { value: "open", label: "Open to it" },
  { value: "unsure", label: "Unsure" },
];

export const MANAGED_BY: Option[] = [
  { value: "self", label: "Myself" },
  { value: "parent_guardian", label: "A parent / guardian" },
  { value: "both", label: "Both" },
];

export const DIETS: Option[] = [
  { value: "vegetarian", label: "Vegetarian" },
  { value: "non_vegetarian", label: "Non-vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "jain", label: "Jain" },
  { value: "no_preference", label: "No preference" },
];

export const RELOCATION: Option[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "open", label: "Open to it" },
];

export const CITY_TIERS: Option[] = [
  { value: "metro", label: "Metro" },
  { value: "tier_1", label: "Tier 1" },
  { value: "tier_2", label: "Tier 2" },
  { value: "tier_3", label: "Tier 3" },
  { value: "other", label: "Other" },
];

// --- Life Blueprint ---------------------------------------------------------
export const BP_CAREER: Option[] = [
  { value: "both_work", label: "Both partners work" },
  { value: "flexible", label: "Flexible / depends" },
  { value: "one_partner_home", label: "One partner at home" },
];
export const BP_LIVING: Option[] = [
  { value: "nuclear", label: "Nuclear household" },
  { value: "joint", label: "Joint family" },
  { value: "near_family", label: "Near family, own place" },
  { value: "flexible", label: "Flexible" },
];
export const BP_CHORES: Option[] = [
  { value: "equal", label: "Split equally" },
  { value: "by_preference", label: "By who prefers what" },
  { value: "hire_help", label: "Hire help" },
];
export const BP_FINANCES: Option[] = [
  { value: "joint", label: "Joint finances" },
  { value: "separate", label: "Separate finances" },
  { value: "hybrid", label: "Hybrid" },
];
export const BP_SURNAME: Option[] = [
  { value: "yes", label: "Change surname" },
  { value: "no", label: "Keep surname" },
  { value: "either", label: "Either is fine" },
  { value: "not_applicable", label: "Not applicable" },
];
export const BP_PARENTS: Option[] = [
  { value: "shared_both_sides", label: "Shared, both sides" },
  { value: "my_side", label: "Mostly my side" },
  { value: "their_side", label: "Mostly their side" },
  { value: "discuss", label: "Discuss case by case" },
];

// --- Questionnaires ---------------------------------------------------------
export const LIFE_VALUES: Option[] = [
  { value: "family", label: "Family" },
  { value: "career", label: "Career" },
  { value: "religion", label: "Religion / faith" },
  { value: "travel", label: "Travel" },
  { value: "social_life", label: "Social life" },
  { value: "independence", label: "Independence" },
];

export const BIG_FIVE = [
  { key: "openness", label: "Open to new experiences" },
  { key: "conscientiousness", label: "Organised & dependable" },
  { key: "extraversion", label: "Outgoing & social" },
  { key: "agreeableness", label: "Warm & agreeable" },
  { key: "calmness", label: "Calm under stress" },
] as const;

export const WEDDING_STYLES: Option[] = [
  { value: "court", label: "Court marriage" },
  { value: "small_intimate", label: "Small & intimate" },
  { value: "traditional", label: "Traditional" },
  { value: "no_preference", label: "No preference" },
];

export const WEDDING_BUDGET: Option[] = [
  { value: "low", label: "Keep it low-cost" },
  { value: "medium", label: "Moderate" },
  { value: "high", label: "Willing to spend" },
  { value: "no_preference", label: "No preference" },
];

export const WHO_PAYS_DATES: Option[] = [
  { value: "split", label: "Split it" },
  { value: "whoever_invites", label: "Whoever invites" },
  { value: "me", label: "Usually me" },
  { value: "partner", label: "Usually my partner" },
];

// Conflict-style scenarios (Gottman-inspired). Each option maps to a style.
export const CONFLICT_SCENARIOS = [
  {
    id: "forgot_plans",
    prompt: "Your partner forgets plans you were excited about. You…",
    options: [
      { value: "collaborative", label: "Calmly say it hurt and plan a redo together" },
      { value: "validating", label: "Let them explain, then share how you felt" },
      { value: "avoidant", label: "Say it's fine and move on" },
      { value: "volatile", label: "Call it out sharply in the moment" },
    ],
  },
  {
    id: "money_disagreement",
    prompt: "You disagree about a big purchase. You…",
    options: [
      { value: "collaborative", label: "Look at the budget together and decide" },
      { value: "validating", label: "Hear their reasoning before pushing back" },
      { value: "avoidant", label: "Drop it to keep the peace" },
      { value: "volatile", label: "Dig in until they agree" },
    ],
  },
  {
    id: "in_laws",
    prompt: "In-laws overstep a boundary. You…",
    options: [
      { value: "collaborative", label: "Agree a united response as a couple" },
      { value: "validating", label: "Acknowledge it's hard for both of you" },
      { value: "avoidant", label: "Avoid the topic entirely" },
      { value: "volatile", label: "React strongly and vent" },
    ],
  },
  {
    id: "stressed_day",
    prompt: "Your partner comes home stressed and snaps. You…",
    options: [
      { value: "collaborative", label: "Give space, then talk it through" },
      { value: "validating", label: "Ask what's wrong and listen" },
      { value: "avoidant", label: "Withdraw and wait it out" },
      { value: "volatile", label: "Snap back" },
    ],
  },
] as const;

// --- Types for the wizard state --------------------------------------------
export type ProfileCore = {
  display_name: string | null;
  full_name: string | null;
  date_of_birth: string | null;
  bio: string | null;
  interests: string[];
  gender: string | null;
  gender_self_describe: string | null;
  pronouns: string | null;
  pronouns_custom: string | null;
  relationship_intent: string | null;
  marriage_timeline: string | null;
  kids: string | null;
  managed_by: string | null;
  religion: string | null;
  community: string | null;
  mother_tongue: string | null;
  diet: string | null;
  education: string | null;
  profession: string | null;
  city: string | null;
  city_tier: string | null;
  relocation_willingness: string | null;
  height_cm: number | null;
  no_dowry_pledge: boolean;
  is_discoverable: boolean;
  discreet_mode: boolean;
  photo_blur_until_match: boolean;
  hide_from_city: boolean;
  hide_from_employer: boolean;
  onboarding_completed: boolean;
};

export type IdentityRow = {
  orientation: string | null;
  orientation_self_describe: string | null;
  gender_history: string | null;
  show_orientation_publicly: boolean;
  show_gender_history_publicly: boolean;
};

export type PreferencesRow = {
  interested_in: string[];
  age_min: number;
  age_max: number;
  acceptable_intents: string[];
  timeline_overlap_required: boolean;
  kids_is_dealbreaker: boolean;
  use_caste_in_ranking: boolean;
  use_religion_in_ranking: boolean;
};

export type BlueprintRow = {
  career_after_marriage: string | null;
  living_arrangement: string | null;
  chores_split: string | null;
  finances: string | null;
  relocation: string | null;
  surname_change: string | null;
  caring_for_parents: string | null;
};

export const labelOf = (opts: Option[], value: string | null | undefined) =>
  opts.find((o) => o.value === value)?.label ?? null;
