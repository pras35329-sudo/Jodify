import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const ML_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL ?? "http://localhost:8000";

/**
 * Proxy for the AI profile helper (F17). Requires an authenticated user so the
 * ML endpoint isn't open to the world. Falls back to a local template if the
 * ML service is unreachable, so the demo works even with ML offline.
 */
export async function POST(req: Request) {
  if (isSupabaseConfigured) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const body = await req.json().catch(() => ({}));

  try {
    const res = await fetch(`${ML_URL}/profile/assist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`ML ${res.status}`);
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json(localFallback(body));
  }
}

function localFallback(b: any) {
  const parts: string[] = [];
  parts.push(b.display_name ? `Hi, I'm ${b.display_name}.` : "Hi there.");
  if (b.profession && b.city) parts.push(`I work in ${b.profession} and I'm based in ${b.city}.`);
  else if (b.profession) parts.push(`I work in ${b.profession}.`);
  else if (b.city) parts.push(`I'm based in ${b.city}.`);
  const interests: string[] = Array.isArray(b.interests) ? b.interests.slice(0, 3) : [];
  if (interests.length === 1) parts.push(`Outside work, I'm really into ${interests[0]}.`);
  else if (interests.length > 1)
    parts.push(
      `Outside work, I'm into ${interests.slice(0, -1).join(", ")} and ${interests[interests.length - 1]}.`,
    );
  if (b.relationship_intent)
    parts.push(`I'm here looking for ${String(b.relationship_intent).replace(/_/g, " ")}, at my own pace.`);
  return {
    improved_bio: parts.join(" ").slice(0, 600),
    tips: [
      "Add one specific detail only you would say.",
      "End with a light question to make replies easy.",
    ],
    source: "fallback",
  };
}
