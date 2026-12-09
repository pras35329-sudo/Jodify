import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/local-time";
import { VerifyActions } from "@/components/admin/verify-actions";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Verifications — Jodify Admin" };
export const dynamic = "force-dynamic";

const STATUS_ORDER: Record<string, number> = { pending: 0, verified: 1, rejected: 1 };

export default async function AdminVerifications() {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const { data: rows } = await admin
    .from("aadhaar_checks")
    .select("id, user_id, status, fail_reason, doc_path, selfie_path, purged, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  // Pending first, then most recent.
  const sorted = [...(rows ?? [])].sort(
    (a: any, b: any) =>
      (STATUS_ORDER[a.status] ?? 2) - (STATUS_ORDER[b.status] ?? 2) ||
      b.created_at.localeCompare(a.created_at),
  );
  const pendingCount = sorted.filter((r: any) => r.status === "pending").length;

  const userIds = Array.from(new Set(sorted.map((r: any) => r.user_id)));
  const { data: people } = userIds.length
    ? await admin.from("profiles").select("id, display_name, full_name, date_of_birth").in("id", userIds)
    : { data: [] as any[] };
  const prof = new Map((people ?? []).map((p: any) => [p.id, p]));

  // Only PENDING submissions still have their files in storage — a decision
  // (approve/reject) deletes them. So we only ever sign + link pending rows;
  // decided rows show no link (otherwise the admin gets a 404 on a deleted file).
  const paths = sorted
    .flatMap((r: any) => (r.status === "pending" ? [r.doc_path, r.selfie_path] : []))
    .filter(Boolean);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await admin.storage.from("aadhaar-uploads").createSignedUrls(paths, 300);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  return (
    <div>
      <PageHeader
        title="Identity verifications"
        subtitle={
          pendingCount
            ? `${pendingCount} waiting for review. Open the Aadhaar and selfie, confirm they match the profile, then Approve or Reject. Files are deleted on decision.`
            : "No submissions are waiting. Files are deleted once a decision is made."
        }
      />
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Profile name / DOB</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Documents</th>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Decision</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r: any) => {
              const p = prof.get(r.user_id);
              return (
                <tr key={r.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <Link href={`/admin/users/${r.user_id}`} className="underline">
                      {p?.display_name ?? r.user_id.slice(0, 8)}
                    </Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div>{p?.full_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{p?.date_of_birth ?? "—"}</div>
                  </td>
                  <td className="px-3 py-2">
                    {r.status === "verified" ? (
                      <span className="font-medium text-emerald-600">Verified</span>
                    ) : r.status === "pending" ? (
                      <span className="font-medium text-amber-600">Pending</span>
                    ) : (
                      <span className="text-red-600">Rejected{r.fail_reason ? ` · ${r.fail_reason}` : ""}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {r.status !== "pending" ? (
                      <span className="text-xs text-muted-foreground">deleted</span>
                    ) : (
                      <span className="flex gap-2">
                        {signed.get(r.doc_path) ? (
                          <a href={signed.get(r.doc_path)} target="_blank" rel="noreferrer" className="text-xs underline">
                            Aadhaar
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">Aadhaar missing</span>
                        )}
                        {signed.get(r.selfie_path) ? (
                          <a href={signed.get(r.selfie_path)} target="_blank" rel="noreferrer" className="text-xs underline">
                            selfie
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">selfie missing</span>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <LocalTime iso={r.created_at} kind="datetime" />
                  </td>
                  <td className="px-3 py-2">
                    {r.status === "pending" ? (
                      <VerifyActions checkId={r.id} />
                    ) : (
                      <span className="text-xs text-muted-foreground">done</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  No verification submissions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
