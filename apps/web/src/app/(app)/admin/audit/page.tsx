import Link from "next/link";

import { LocalTime } from "@/components/local-time";
import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Audit log — Jodify Admin" };
export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  revoke_verification: "Revoked verification",
  unblock: "Unblocked",
  ban_permanent: "Banned permanently",
  suspend: "Suspended",
};

export default async function AdminAudit() {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const { data: rows } = await admin
    .from("admin_audit_log")
    .select("id, actor_id, action, target_type, target_id, details, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const actorIds = Array.from(new Set((rows ?? []).map((r: any) => r.actor_id).filter(Boolean)));
  const { data: actors } = actorIds.length
    ? await admin.from("profiles").select("id, display_name").in("id", actorIds)
    : { data: [] as any[] };
  const name = new Map((actors ?? []).map((a: any) => [a.id, a.display_name]));

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every admin action, newest first. This log can't be edited." />
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Admin</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Target</th>
              <th className="px-3 py-2">Note</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r: any) => (
              <tr key={r.id} className="border-t align-top">
                <td className="px-3 py-2 whitespace-nowrap">
                  <LocalTime iso={r.created_at} kind="datetime" />
                </td>
                <td className="px-3 py-2">{name.get(r.actor_id) ?? r.actor_id?.slice(0, 8) ?? "—"}</td>
                <td className="px-3 py-2 font-medium">{ACTION_LABEL[r.action] ?? r.action}</td>
                <td className="px-3 py-2">
                  {r.target_type === "user" && r.target_id ? (
                    <Link href={`/admin/users/${r.target_id}`} className="underline">
                      user
                    </Link>
                  ) : (
                    r.target_type ?? "—"
                  )}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{r.details?.reason ?? r.details?.note ?? "—"}</td>
              </tr>
            ))}
            {(rows ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No admin actions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
