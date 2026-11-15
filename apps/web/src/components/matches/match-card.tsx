"use client";

import { ChevronDown, Heart, HeartHandshake, X } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  BP_CAREER,
  BP_CHORES,
  BP_FINANCES,
  BP_LIVING,
  BP_PARENTS,
  BP_SURNAME,
  GENDERS,
  RELOCATION,
  labelOf,
  type Option,
} from "@/lib/profile";

const BP_OPTIONS: Record<string, Option[]> = {
  career_after_marriage: BP_CAREER,
  living_arrangement: BP_LIVING,
  chores_split: BP_CHORES,
  finances: BP_FINANCES,
  relocation: RELOCATION,
  surname_change: BP_SURNAME,
  caring_for_parents: BP_PARENTS,
};

export type MatchCardData = {
  candidate_id: string;
  score: number;
  explanation: string;
  components?: Record<string, number>;
  blueprint_comparison: {
    field: string;
    label: string;
    a: string;
    b: string;
    aligned: boolean;
  }[];
  profile: {
    display_name: string | null;
    age: number | null;
    city: string | null;
    gender: string | null;
    profession: string | null;
    interests: string[];
    bio: string | null;
    no_dowry_pledge: boolean;
    photo_url: string | null;
  };
};

function CompatBar({ label, value }: { label: string; value?: number }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function MatchCard({
  data,
  onLike,
  onPass,
  busy,
}: {
  data: MatchCardData;
  onLike: (id: string) => void;
  onPass: (id: string) => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const p = data.profile;
  const pct = Math.round(data.score * 100);

  return (
    <Card className="overflow-hidden">
      <div className="aspect-[4/3] w-full bg-secondary">
        {p.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photo_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <HeartHandshake className="h-10 w-10 text-muted-foreground" />
          </div>
        )}
      </div>

      <CardContent className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold">
              {p.display_name ?? "Someone"}
              {p.age != null && (
                <span className="ml-1.5 font-normal text-muted-foreground">{p.age}</span>
              )}
            </h3>
            <p className="text-sm text-muted-foreground">
              {[labelOf(GENDERS, p.gender), p.city, p.profession]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <Badge className="shrink-0">{pct}% match</Badge>
        </div>

        {/* F18 — explainable match */}
        <p className="rounded-lg bg-accent/40 p-3 text-sm">{data.explanation}</p>

        {/* F4 / F12 — financial + conflict compatibility (plus values/interests) */}
        {data.components && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <CompatBar label="Financial" value={data.components.financial} />
            <CompatBar label="Conflict style" value={data.components.conflict} />
            <CompatBar label="Values" value={data.components.values} />
            <CompatBar label="Interests" value={data.components.interests} />
          </div>
        )}

        {p.interests.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.interests.slice(0, 6).map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </div>
        )}

        {p.no_dowry_pledge && <Badge variant="success">No-dowry pledge</Badge>}

        {/* F2 — blueprint comparison */}
        {data.blueprint_comparison.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="flex items-center gap-1 text-sm font-medium text-primary"
            >
              Life Blueprint comparison
              <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </button>
            {open && (
              <ul className="mt-2 space-y-1.5">
                {data.blueprint_comparison.map((r) => (
                  <li key={r.field} className="flex items-center gap-2 text-sm">
                    <span aria-hidden>{r.aligned ? "✅" : "⚠️"}</span>
                    <span className="text-muted-foreground">{r.label}:</span>
                    <span>
                      {labelOf(BP_OPTIONS[r.field] ?? [], r.b) ?? r.b}
                      {!r.aligned && (
                        <span className="text-muted-foreground">
                          {" "}
                          (you: {labelOf(BP_OPTIONS[r.field] ?? [], r.a) ?? r.a})
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => onPass(data.candidate_id)}
            disabled={busy}
          >
            <X className="h-4 w-4" /> Pass
          </Button>
          <Button
            className="flex-1"
            onClick={() => onLike(data.candidate_id)}
            disabled={busy}
          >
            <Heart className="h-4 w-4" /> Like
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
