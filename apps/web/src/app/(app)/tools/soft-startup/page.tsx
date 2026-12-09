import { PageHeader } from "@/components/page-header";
import { ToneCoach } from "@/components/tools/tone-check";
import { requireUser } from "@/lib/me";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Soft start-up coach — Jodify" };
export const dynamic = "force-dynamic";

const HORSEMEN = [
  ["Criticism", "Attacking the person (“you always…”)", "Gentle start-up: “I feel … about … I need …”"],
  ["Contempt", "Mockery, eye-rolling, superiority", "Build appreciation — say what you value"],
  ["Defensiveness", "Counter-attacking, “not my fault”", "Take responsibility, even for a part"],
  ["Stonewalling", "Shutting down, “whatever”", "Take a 20-minute break, then come back"],
];

export default async function SoftStartupPage() {
  await requireUser(createClient());
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
      <PageHeader
        title="Soft start-up coach"
        subtitle="Fear of choosing the wrong partner is often fear of fighting badly. Practise saying hard things in a way that brings you closer."
      />
      <div className="rounded-3xl border bg-card p-5 shadow-soft">
        <ToneCoach />
      </div>
      <div className="rounded-3xl border bg-card p-5 shadow-soft">
        <h2 className="text-xl">Gottman&apos;s Four Horsemen — and their antidotes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Decades of research by John Gottman found these four patterns predict relationships breaking
          down. Every one has a learnable antidote.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {HORSEMEN.map(([name, what, fix]) => (
            <div key={name} className="rounded-2xl border bg-secondary/40 p-4">
              <p className="font-semibold">{name}</p>
              <p className="text-sm text-muted-foreground">{what}</p>
              <p className="mt-2 text-sm">
                <span className="font-medium text-primary">Antidote: </span>
                {fix}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
