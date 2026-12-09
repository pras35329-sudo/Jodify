"use client";

import {
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Lock,
  MapPin,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";

import { Avatar } from "@/components/avatar";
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
  DIETS,
  GENDERS,
  INTENTS,
  KIDS,
  PRONOUNS,
  RELOCATION,
  TIMELINES,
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

type BpStatus = "aligned" | "flexible" | "mismatch";

export type MatchCardData = {
  candidate_id: string;
  score: number | null;
  explanation: string;
  worth_discussing?: string[];
  liked_you?: boolean;
  shap?: { feature: string; label: string; shap: number }[];
  components?: Record<string, number>;
  blueprint_comparison: {
    field: string;
    label: string;
    a: string;
    b: string;
    aligned: boolean;
    status?: BpStatus;
  }[];
  profile: {
    display_name: string | null;
    age: number | null;
    city: string | null;
    gender: string | null;
    gender_self_describe?: string | null;
    pronouns?: string | null;
    pronouns_custom?: string | null;
    profession: string | null;
    education?: string | null;
    interests: string[];
    bio: string | null;
    diet?: string | null;
    height_cm?: number | null;
    relationship_intent?: string | null;
    marriage_timeline?: string | null;
    kids?: string | null;
    no_dowry_pledge: boolean;
    is_demo: boolean;
    is_verified: boolean;
    last_active_at?: string | null;
    photo_urls: string[];
    photo_blurred: boolean;
  };
};

const STATUS_STYLE: Record<BpStatus, { icon: string; cls: string; text: string }> = {
  aligned: { icon: "✓", cls: "text-emerald-600 dark:text-emerald-400", text: "Aligned" },
  flexible: { icon: "≈", cls: "text-sky-600 dark:text-sky-400", text: "Compatible" },
  mismatch: { icon: "!", cls: "text-amber-600 dark:text-amber-400", text: "Worth discussing" },
};

function CompatBar({ label, value }: { label: string; value?: number }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function activity(lastActive?: string | null) {
  if (!lastActive) return null;
  const h = (Date.now() - new Date(lastActive).getTime()) / 36e5;
  if (h < 24) return "Active today";
  if (h < 24 * 7) return "Active this week";
  return null;
}

function Photos({ urls, blurred, name }: { urls: string[]; blurred: boolean; name: string | null }) {
  const [i, setI] = useState(0);
  if (urls.length === 0) {
    return (
      <div className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-primary/15 via-accent to-secondary">
        {blurred ? (
          <>
            <Lock className="h-8 w-8 text-primary/70" />
            <p className="max-w-[16rem] text-center text-sm text-muted-foreground">
              Photos unlock when you both like each other.
            </p>
          </>
        ) : (
          <Avatar name={name} size={96} />
        )}
      </div>
    );
  }
  return (
    <div className="relative aspect-[4/5] w-full bg-secondary">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={urls[i]} alt={`${name ?? "Match"} photo ${i + 1}`} className="h-full w-full object-cover" />
      {urls.length > 1 && (
        <>
          <div className="absolute inset-x-3 top-2 flex gap-1">
            {urls.map((_, k) => (
              <span key={k} className={cn("h-1 flex-1 rounded-full", k === i ? "bg-white" : "bg-white/40")} />
            ))}
          </div>
          <button
            type="button"
            aria-label="Previous photo"
            onClick={() => setI((x) => (x - 1 + urls.length) % urls.length)}
            className="absolute inset-y-0 left-0 flex w-1/3 items-center justify-start pl-2 text-white/0 hover:text-white/90"
          >
            <ChevronLeft className="h-6 w-6 drop-shadow" />
          </button>
          <button
            type="button"
            aria-label="Next photo"
            onClick={() => setI((x) => (x + 1) % urls.length)}
            className="absolute inset-y-0 right-0 flex w-1/3 items-center justify-end pr-2 text-white/0 hover:text-white/90"
          >
            <ChevronRight className="h-6 w-6 drop-shadow" />
          </button>
        </>
      )}
    </div>
  );
}

export function MatchCard({
  data,
  onLike,
  onPass,
  busy,
  likeLabel,
  passLabel = "Pass",
}: {
  data: MatchCardData;
  onLike: (id: string) => void;
  onPass: (id: string) => void;
  busy: boolean;
  likeLabel?: string;
  passLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const p = data.profile;
  const pct = data.score == null ? null : Math.round(data.score * 100);
  const pronoun = p.pronouns === "custom" ? p.pronouns_custom : labelOf(PRONOUNS, p.pronouns);
  const gender = p.gender === "self_describe" ? p.gender_self_describe : labelOf(GENDERS, p.gender);
  const active = activity(p.last_active_at);
  const statusOf = (r: MatchCardData["blueprint_comparison"][number]): BpStatus =>
    r.status ?? (r.aligned ? "aligned" : "mismatch");
  const facts = [
    labelOf(INTENTS, p.relationship_intent),
    p.marriage_timeline ? `Marriage: ${labelOf(TIMELINES, p.marriage_timeline)}` : null,
    labelOf(KIDS, p.kids),
    labelOf(DIETS, p.diet),
    p.height_cm ? `${p.height_cm} cm` : null,
    p.education,
  ].filter(Boolean) as string[];

  return (
    <Card className="animate-fade-up overflow-hidden rounded-3xl transition-shadow duration-300 hover:shadow-lift">
      <div className="relative">
        <Photos urls={p.photo_urls} blurred={p.photo_blurred} name={p.display_name} />
        <div className="absolute left-3 top-4 flex flex-wrap gap-1.5">
          {data.liked_you && (
            <Badge variant="solid">
              <Sparkles className="mr-1 h-3 w-3" /> Likes you
            </Badge>
          )}
          {p.is_demo && (
            <Badge variant="glass" title="Synthetic profile for the academic demo">
              Demo profile
            </Badge>
          )}
        </div>
        {pct != null && (
          <Badge variant="glass" className="absolute right-3 top-4 text-sm font-semibold">{pct}% match</Badge>
        )}
      </div>

      <CardContent className="space-y-4 p-5">
        <div>
          <h3 className="flex flex-wrap items-center gap-1.5 text-2xl">
            {p.display_name ?? "Someone"}
            {p.age != null && <span className="font-normal text-muted-foreground">{p.age}</span>}
            {p.is_verified && <BadgeCheck className="h-5 w-5 text-sky-500" aria-label="Selfie verified" />}
          </h3>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            {[gender, pronoun].filter(Boolean).join(" · ")}
            {p.city && (
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="h-3.5 w-3.5" /> {p.city}
              </span>
            )}
            {p.profession && <span>· {p.profession}</span>}
          </p>
          {active && <p className="mt-0.5 text-xs font-medium text-emerald-600">● {active}</p>}
        </div>

        {/* F18 — why you matched */}
        <div className="rounded-2xl border border-primary/10 bg-gradient-to-br from-accent to-secondary/60 p-3.5 text-sm leading-relaxed">
          <p>{data.explanation}</p>
          {data.worth_discussing && data.worth_discussing.length > 0 && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-amber-700 dark:text-amber-300">Worth talking about: </span>
              {data.worth_discussing.join("; ")}.
            </p>
          )}
        </div>

        {p.bio && (
          <div>
            <p className={cn("text-sm leading-relaxed", !bioOpen && "line-clamp-3")}>{p.bio}</p>
            {p.bio.length > 160 && (
              <button type="button" onClick={() => setBioOpen((v) => !v)} className="text-xs font-medium text-primary">
                {bioOpen ? "Show less" : "Read more"}
              </button>
            )}
          </div>
        )}

        {facts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {facts.map((f) => (
              <Badge key={f} variant="outline" className="font-normal">
                {f}
              </Badge>
            ))}
          </div>
        )}

        {/* F4 / F12 — compatibility breakdown */}
        {data.components && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <CompatBar label="Life Blueprint" value={data.components.blueprint} />
            <CompatBar label="Life goals" value={data.components.life_goals} />
            <CompatBar label="Values" value={data.components.values} />
            <CompatBar label="Conflict style" value={data.components.conflict} />
            <CompatBar label="Money" value={data.components.financial} />
            <CompatBar label="Interests" value={data.components.interests} />
          </div>
        )}

        {/* F18 — SHAP: which factors pushed the mutual-interest model up or down */}
        {data.shap && data.shap.length > 0 && (
          <details className="group rounded-xl border p-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
              What drove this match
              <span className="text-xs font-normal text-muted-foreground group-open:hidden">AI explanation (SHAP)</span>
            </summary>
            <ul className="mt-3 space-y-1.5">
              {(() => {
                const max = Math.max(...data.shap!.map((x) => Math.abs(x.shap)), 1e-6);
                return data.shap!.map((x) => (
                  <li key={x.feature} className="grid grid-cols-[1fr_auto] items-center gap-2 text-xs">
                    <span className="truncate">{x.label}</span>
                    <span className="flex w-28 items-center">
                      <span className="flex h-2 w-1/2 justify-end">
                        {x.shap < 0 && (
                          <span className="h-full rounded-l-full bg-amber-500" style={{ width: `${(Math.abs(x.shap) / max) * 100}%` }} />
                        )}
                      </span>
                      <span className="h-3 w-px bg-border" />
                      <span className="flex h-2 w-1/2">
                        {x.shap > 0 && (
                          <span className="h-full rounded-r-full bg-emerald-500" style={{ width: `${(x.shap / max) * 100}%` }} />
                        )}
                      </span>
                    </span>
                  </li>
                ));
              })()}
            </ul>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Green pushed towards a mutual match, amber away — exact SHAP values of our reciprocal model, averaged over both directions.
            </p>
          </details>
        )}

        {p.interests.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.interests.slice(0, 8).map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </div>
        )}

        {p.no_dowry_pledge && <Badge variant="success">No-dowry pledge</Badge>}

        {/* F2 — Life Blueprint comparison */}
        {data.blueprint_comparison.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="flex items-center gap-1 text-sm font-medium text-primary"
              aria-expanded={open}
            >
              Life Blueprint comparison
              <span className="text-xs font-normal text-muted-foreground">
                ({data.blueprint_comparison.filter((r) => statusOf(r) !== "mismatch").length}/
                {data.blueprint_comparison.length} compatible)
              </span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </button>
            {open && (
              <ul className="mt-2 space-y-1.5">
                {data.blueprint_comparison.map((r) => {
                  const st = STATUS_STYLE[statusOf(r)];
                  return (
                    <li key={r.field} className="flex items-start gap-2 text-sm">
                      <span className={cn("w-4 shrink-0 text-center font-bold", st.cls)} aria-label={st.text}>
                        {st.icon}
                      </span>
                      <span>
                        <span className="text-muted-foreground">{r.label}: </span>
                        {labelOf(BP_OPTIONS[r.field] ?? [], r.b) ?? r.b}
                        {r.a !== r.b && (
                          <span className="text-muted-foreground">
                            {" "}
                            (you: {labelOf(BP_OPTIONS[r.field] ?? [], r.a) ?? r.a})
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <Button variant="outline" size="lg" className="flex-1" onClick={() => onPass(data.candidate_id)} disabled={busy}>
            <X className="h-4 w-4" /> {passLabel}
          </Button>
          <Button size="lg" className="flex-1" onClick={() => onLike(data.candidate_id)} disabled={busy}>
            <Heart className="h-4 w-4" /> {likeLabel ?? (data.liked_you ? "Like back" : "Like")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
