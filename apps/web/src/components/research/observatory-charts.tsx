"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

export function TrendChart({ data }: { data: any[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: -10, right: 20, top: 10 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis dataKey="round" tick={{ fontSize: 12 }} />
          <YAxis yAxisId="age" domain={[16, 21]} tick={{ fontSize: 12 }} />
          <YAxis yAxisId="pct" orientation="right" domain={[0, 70]} tick={{ fontSize: 12 }} />
          <Tooltip />
          <Line yAxisId="age" type="monotone" dataKey="median_age_marriage_women" name="Median age at marriage (women)" stroke="hsl(var(--primary))" strokeWidth={3} />
          <Line yAxisId="pct" type="monotone" dataKey="married_by_18_pct" name="% married by 18 (women 20–24)" stroke="hsl(var(--gold))" strokeWidth={3} />
          <Line yAxisId="pct" type="monotone" dataKey="women_secondary_plus_pct" name="% women with secondary+ education" stroke="#10b981" strokeWidth={2} strokeDasharray="5 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatesChart({ data }: { data: any[] }) {
  return (
    <div style={{ height: Math.max(420, data.length * 18) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 40, right: 20 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
          <XAxis type="number" domain={[16, 25]} tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="state" width={130} tick={{ fontSize: 11 }} interval={0} />
          <Tooltip />
          <Bar dataKey="median_age_marriage_women" name="Median age at first marriage" fill="hsl(var(--primary))" radius={[0, 6, 6, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EducationScatter({ data }: { data: any[] }) {
  const pts = data
    .filter((d) => d.women_secondary_plus_pct != null)
    .map((d) => ({ x: d.women_secondary_plus_pct, y: d.median_age_marriage_women, name: d.state }));
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ left: -10, right: 20, top: 10 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis type="number" dataKey="x" name="Women with secondary+ education" unit="%" domain={[40, 100]} tick={{ fontSize: 12 }} />
          <YAxis type="number" dataKey="y" name="Median marriage age" domain={[16, 25]} tick={{ fontSize: 12 }} />
          <ZAxis range={[60, 60]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ payload }) =>
              payload?.[0] ? (
                <div className="rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow">
                  <p className="font-semibold">{(payload[0].payload as any).name}</p>
                  <p>{(payload[0].payload as any).x}% educated · age {(payload[0].payload as any).y}</p>
                </div>
              ) : null
            }
          />
          <Scatter data={pts} fill="hsl(var(--primary))" fillOpacity={0.75} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
