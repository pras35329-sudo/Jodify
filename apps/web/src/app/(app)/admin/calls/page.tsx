import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/local-time";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Call reports — Jodify Admin" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  nudity: "Nudity / sexual content",
  gesture: "Obscene gesture",
  abuse: "Abusive language",
};

/**
 * What the AI safety guard caught during video calls (Phase 18).
 *
 * The guard already applied a *temporary* account suspension that lasts until
 * the admin reviews it. Here the admin watches the 30 s evidence frames, then
 * uses the user's page to overturn (unban) or make the ban permanent.
 */
export default async function AdminCalls() {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const { data: rows } = await admin
    .from("call_violations")
    .select("id, call_id, offender_id, kind, scores, transcript, evidence_path, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const offenders = Array.from(new Set((rows ?? []).map((r: any) => r.offender_id)));
  const { data: people } = offenders.length
    ? await admin.from("profiles").select("id, display_name").in("id", offenders)
    : { data: [] as any[] };
  const name = new Map((people ?? []).map((p: any) => [p.id, p.display_name]));

  // Sign the first few evidence frames for each violation (short-lived URLs).
  const frames = new Map<string, string[]>();
  for (const r of rows ?? []) {
    if (!r.evidence_path) continue;
    const { data: list } = await admin.storage.from("call-evidence").list(r.evidence_path, {
      limit: 6,
      sortBy: { column: "name", order: "asc" },
    });
    const paths = (list ?? []).map((f: any) => `${r.evidence_path}/${f.name}`);
    if (!paths.length) continue;
    const { data: signed } = await admin.storage.from("call-evidence").createSignedUrls(paths, 120);
    frames.set(r.id, (signed ?? []).map((s: any) => s.signedUrl).filter(Boolean));
  }

  return (
    <div>
      <PageHeader
        title="Video call reports"
        subtitle="The AI guard ends a call and suspends the account on a violation. Review the 30 s evidence, then overturn or make the ban permanent from the user's page."
      />
      {!rows?.length ? (
        <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
          No call violations yet.
        </p>
      ) : (
        <ul className="space-y-4">
          {rows.map((r: any) => (
            <li key={r.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {KIND_LABEL[r.kind] ?? r.kind}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      — {name.get(r.offender_id) ?? r.offender_id}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <LocalTime iso={r.created_at} /> · status: {r.status}
                  </p>
                </div>
                <a
                  href={`/admin/users/${r.offender_id}`}
                  className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
                >
                  Review user →
                </a>
              </div>

              {r.transcript && (
                <p className="mt-2 rounded-lg bg-muted/50 p-2 text-sm italic">“{r.transcript}”</p>
              )}

              {frames.get(r.id)?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {frames.get(r.id)!.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={src}
                      alt={`Evidence frame ${i + 1}`}
                      className="h-28 w-28 rounded-lg border object-cover"
                    />
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  {r.evidence_path ? "Evidence expired or unavailable." : "No visual evidence (audio violation)."}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
