// Safety copy + mappings for moderation UX (F3, F13).

export type ModerationLabel = "dowry" | "scam" | "toxicity" | string;

export const WARNING_COPY: Record<string, { title: string; body: string }> = {
  dowry: {
    title: "This looks like a dowry or gift demand",
    body:
      "You never have to engage with dowry demands. Demanding, giving, or taking dowry is a punishable offence in India.",
  },
  scam: {
    title: "This looks like a possible scam",
    body:
      "Be careful with requests for money, UPI/crypto transfers, gift cards, or moving the chat off Jodify. Never send money to someone you haven't met.",
  },
  toxicity: {
    title: "This message may be disrespectful",
    body: "You deserve to be treated with respect. You can report or block anytime.",
  },
};

// Dowry Prohibition Act, 1961 — informational, not legal advice.
export const DOWRY_ACT_INFO =
  "Under the Dowry Prohibition Act, 1961, giving, taking, or demanding dowry is illegal in India and punishable with imprisonment and fine. This information is general awareness, not legal advice.";

export function reasonForLabel(label: ModerationLabel): string {
  switch (label) {
    case "dowry":
      return "dowry_demand";
    case "scam":
      return "scam";
    case "toxicity":
      return "harassment";
    default:
      return "other";
  }
}
