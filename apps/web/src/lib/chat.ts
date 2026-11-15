// Guided conversation stages (F11) + polite closure templates (F10).

export const STAGES = ["light", "values", "future"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  light: "Light",
  values: "Values",
  future: "Future",
};

export const STAGE_BLURB: Record<Stage, string> = {
  light: "Ice-breakers — keep it easy and warm.",
  values: "Go a little deeper — what matters to you both.",
  future: "Imagine a life together — the practical and the hopeful.",
};

export function nextStage(s: Stage): Stage | null {
  const i = STAGES.indexOf(s);
  return i < STAGES.length - 1 ? STAGES[i + 1] : null;
}

// One-tap respectful goodbyes — anti-ghosting (F10).
export const GOODBYE_TEMPLATES: { label: string; text: string }[] = [
  {
    label: "Not the right fit",
    text:
      "Thank you for chatting — I've enjoyed getting to know you, but I don't think we're the right fit. Wishing you all the best. 🙏",
  },
  {
    label: "Taking a break",
    text:
      "I've really appreciated our conversation. I'm stepping back from the app for a bit, so I wanted to close this kindly rather than go quiet. Take care!",
  },
  {
    label: "Met someone",
    text:
      "I wanted to be honest and let you know I've started focusing on someone else. Thank you for the lovely chats — all the best to you.",
  },
  {
    label: "Simple & kind",
    text:
      "Thanks so much for your time and openness. I'm going to say a warm goodbye here. Wishing you the very best. 😊",
  },
];
