"use client";

import { useEffect, useState } from "react";

type Format = "time" | "datetime" | "day" | "month";

function format(iso: string, kind: Format): string {
  const d = new Date(iso);
  if (kind === "time") return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (kind === "month") return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  if (kind === "datetime") return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/**
 * Renders a date/time in the VIEWER's locale and timezone.
 *
 * Formatting only after mount avoids React hydration errors: the server
 * (Node, often UTC / another locale) would otherwise print "11:20 am" while the
 * browser prints "11:20 AM", and the mismatch crashes the page in dev.
 */
export function LocalTime({ iso, kind = "time", className }: { iso: string; kind?: Format; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(format(iso, kind)), [iso, kind]);
  return (
    <time dateTime={iso} className={className}>
      {text ?? " "}
    </time>
  );
}
