// Anonymous Marriage Attitudes survey (mirrors services/ml/research.py).
// Kept here so the public survey works even if the ML service is down.

export type SurveyQuestion = { id: string; dim: string; text: string };

export const SURVEY_QUESTIONS: SurveyQuestion[] = [
  { id: "fin1", dim: "finance", text: "I don't feel financially ready for marriage." },
  { id: "fin2", dim: "finance", text: "Wedding and dowry costs worry me." },
  { id: "fam1", dim: "family_pressure", text: "My family pressures me about marriage." },
  { id: "fam2", dim: "family_pressure", text: "It's hard to go against my family's wishes." },
  { id: "gen1", dim: "gender_roles", text: "I worry marriage means unequal gender roles." },
  { id: "gen2", dim: "gender_roles", text: "I fear losing independence in household duties." },
  { id: "fear1", dim: "fear_divorce", text: "Fear of choosing the wrong partner holds me back." },
  { id: "fear2", dim: "fear_divorce", text: "Seeing marriages fail makes me cautious." },
  { id: "car1", dim: "career", text: "I want to focus on my career first." },
  { id: "car2", dim: "career", text: "Marriage could slow my career down." },
  { id: "ind1", dim: "independence", text: "I value my independence too much right now." },
  { id: "ind2", dim: "independence", text: "I like my life the way it is." },
  { id: "kid1", dim: "childfree", text: "Pressure to have children puts me off marriage." },
  { id: "kid2", dim: "childfree", text: "I'm unsure about, or don't want, children." },
  { id: "mh1", dim: "mental_health", text: "Marriage feels overwhelming for my mental health." },
  { id: "mh2", dim: "mental_health", text: "I feel anxious about such a big commitment." },
  { id: "app1", dim: "app_fatigue", text: "Dating/matrimony apps exhaust me." },
  { id: "app2", dim: "app_fatigue", text: "Endless swiping has burned me out." },
  { id: "saf1", dim: "safety", text: "Safety concerns make dating hard for me." },
  { id: "exc1", dim: "exclusion", text: "Matrimony options don't include people like me." },
];

// Outcome variables (what the barriers are used to PREDICT in the analysis).
export const INTENT_ITEM = {
  id: "intent_3y",
  text: "I would like to be married within the next 3 years.",
};
export const WANT_MARRIAGE = [
  { value: "yes", label: "Yes, someday" },
  { value: "maybe", label: "Maybe / not sure" },
  { value: "no", label: "No — and that's my choice" },
  { value: "married", label: "I'm already married" },
];
export const RELATIONSHIP_STATUS = [
  { value: "single", label: "Single" },
  { value: "relationship", label: "In a relationship" },
  { value: "engaged", label: "Engaged" },
  { value: "married", label: "Married" },
];
export const EDUCATION = [
  { value: "school", label: "School" },
  { value: "ug", label: "Undergraduate" },
  { value: "pg", label: "Postgraduate or higher" },
];
export const EMPLOYMENT = [
  { value: "student", label: "Student" },
  { value: "employed", label: "Employed" },
  { value: "self_employed", label: "Self-employed" },
  { value: "not_working", label: "Not working" },
];

// Attention check (data quality): responses that miss it are excluded.
export const ATTENTION_ITEM = {
  id: "attn",
  text: "To show you're reading carefully, please select 4 for this statement.",
  expected: 4,
  insertAfter: 10,
};
export const SURVEY_VERSION = "2.0";

export const AGE_GROUPS = [
  { value: "18-24", label: "18–24" },
  { value: "25-29", label: "25–29" },
  { value: "30-34", label: "30–34" },
  { value: "35+", label: "35+" },
];
export const SURVEY_GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not", label: "Prefer not to say" },
];
export const CITY_TIERS = [
  { value: "metro", label: "Metro" },
  { value: "tier_1", label: "Tier 1" },
  { value: "tier_2", label: "Tier 2" },
  { value: "tier_3", label: "Tier 3" },
];

// Feature code → short name, for the persona → feature mapping on the dashboard.
export const FEATURE_NAMES: Record<string, string> = {
  F2: "Blueprint mismatch view",
  F4: "Financial + simple-wedding",
  F5: "Timeline matching",
  F6: "Kids preference filter",
  F7: "Family Mode",
  F8: "Talk-to-parents helper",
  F9: "Slow matching (5/day)",
  F10: "Polite closure",
  F15: "LGBTQ+ inclusive design",
};
