"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FEATURE_NAMES } from "@/lib/survey";

type Cat = { name: string; value: number };
export type DashboardData = {
  total: number;
  byGender: Cat[];
  byAge: Cat[];
  byTier: Cat[];
  personas: { persona: string; size: number; features: string[] }[];
};

// Categorical hue order (colourblind-safe). Only used so persona bars read as
// distinct identities; demographic charts use a single hue.
const HUES = ["#2563eb", "#ea580c", "#16a34a", "#9333ea", "#0891b2", "#ca8a04", "#dc2626"];

function BarCard({ title, data, colored }: { title: string; data: Cat[]; colored?: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-48 w-full">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: -20 }}>
              <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.5} vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
                interval={0}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
                width={28}
              />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} cursor={{ fill: "hsl(var(--accent))" }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="#2563eb">
                {colored &&
                  data.map((_, i) => <Cell key={i} fill={HUES[i % HUES.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function ResearchDashboard({ data }: { data: DashboardData }) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {data.total} anonymous responses.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        <BarCard title="By gender" data={data.byGender} />
        <BarCard title="By age group" data={data.byAge} />
        <BarCard title="By city tier" data={data.byTier} />
      </div>

      {data.personas.length > 0 && (
        <>
          <BarCard
            title="Persona distribution (KMeans)"
            data={data.personas.map((p) => ({ name: p.persona, value: p.size }))}
            colored
          />

          <div>
            <h2 className="mb-2 text-sm font-semibold">Personas → how Jodify helps</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {data.personas.map((p, i) => (
                <Card key={p.persona + i}>
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: HUES[i % HUES.length] }}
                        aria-hidden
                      />
                      <p className="font-medium">{p.persona}</p>
                      <span className="ml-auto text-xs text-muted-foreground">n={p.size}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.features.map((f) => (
                        <Badge key={f} variant="secondary">
                          {f} · {FEATURE_NAMES[f] ?? f}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
