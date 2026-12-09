import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { LocalTime } from "@/components/local-time";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Verifications — Jodify Admin" };
export const dynamic = "force-dynamic";

const REASON_LABEL: Record<string, string> = {
  bad_qr: "QR unreadable",
  signature: "Signature invalid",
  underage: "Under 18",
  dob: "DOB mismatch",
  name: "Name mismatch",
  face: "Face mismatch",
  liveness: "No live face",
  reused: "Aadhaar reused",
  banned: "Blocklisted",
  bad_upload: "Bad upload",
};

export default async function AdminVerifications() {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const { data: rows } = await admin
    .from("aadhaar_checks")
    .select("id, user_id, status, fail_reason, name_score, dob_match, face_distance, doc_path, selfie_path, purged, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const userIds = Array.from(new Set((rows ?? []).map((r: any) => r.user_id)));
  const { data: people } = userIds.length
    ? await admin.from("profiles").select("id, display_name").in("id", userIds)
    : { data: [] as any[] };
  const name = new Map((people ?? []).map((p: any) => [p.id, p.display_name]));

  // Sign the still-available (un-purged) documents for review.
  const paths = (rows ?? []).flatMap((r: any) => (r.purged ? [] : [r.doc_path, r.selfie_path])).filter(Boolean);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await admin.storage.from("aadhaar-uploads").createSignedUrls(paths, 120);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  return (
    <div>
      <PageHeader
        title="Aadhaar verifications"
        subtitle="Automatic checks. Documents are available for 24 hours, then deleted — only the result stays."
      />
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Result</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">DOB</th>
              <th className="px-3 py-2">Face</th>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Document</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r: any) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">
                  <Link href={`/admin/users/${r.user_id}`} className="underline">
                    {name.get(r.user_id) ?? r.user_id.slice(0, 8)}
                  </Link>
                </td>
                <td className="px-3 py-2">
                  {r.status === "verified" ? (
                    <span className="font-medium text-emerald-600">Verified</span>
                  ) : (
                    <span className="text-red-600">{REASON_LABEL[r.fail_reason] ?? r.fail_reason ?? "Rejected"}</span>
                  )}
                </td>
                <td className="px-3 py-2">{r.name_score != null ? `${r.name_score}%` : "—"}</td>
                <td className="px-3 py-2">{r.dob_match == null ? "—" : r.dob_match ? "✓" : "✗"}</td>
                <td className="px-3 py-2">{r.face_distance != null ? Number(r.face_distance).toFixed(2) : "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <LocalTime iso={r.created_at} kind="datetime" />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {r.purged ? (
                    <span className="text-xs text-muted-foreground">deleted</span>
                  ) : (
                    <span className="flex gap-2">
                      {signed.get(r.doc_path) && (
                        <a href={signed.get(r.doc_path)} target="_blank" rel="noreferrer" className="text-xs underline">
                          Aadhaar
                        </a>
                      )}
                      {signed.get(r.selfie_path) && (
                        <a href={signed.get(r.selfie_path)} target="_blank" rel="noreferrer" className="text-xs underline">
                          selfie
                        </a>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {(rows ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  No verification attempts yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
