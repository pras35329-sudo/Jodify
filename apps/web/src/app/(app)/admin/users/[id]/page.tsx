import Link from "next/link";
import { notFound } from "next/navigation";

import { UserActions } from "@/components/admin/user-actions";
import { LocalTime } from "@/components/local-time";
import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "User — Jodify Admin" };
export const dynamic = "force-dynamic";

export default async function AdminUserDetail({ params }: { params: { id: string } }) {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const { data: u } = await admin
    .from("profiles")
    .select("id, display_name, full_name, city, role, aadhaar_verified, aadhaar_verified_at, is_discoverable, created_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!u) notFound();

  const [{ data: checks }, { data: sanctions }, { data: reports }, { count: fraudN }] = await Promise.all([
    admin.from("aadhaar_checks").select("status, fail_reason, created_at").eq("user_id", u.id).order("created_at", { ascending: false }).limit(10),
    admin.from("user_sanctions").select("id, kind, source, status, reason, created_at").eq("user_id", u.id).order("created_at", { ascending: false }).limit(10),
    admin.from("reports").select("id, reason, status, created_at").eq("reported_user_id", u.id).order("created_at", { ascending: false }).limit(10),
    admin.from("reports").select("id", { count: "exact", head: true }).eq("reported_user_id", u.id),
  ]);

  const active = (sanctions ?? []).find((s: any) => s.status === "active") ?? null;

  return (
    <div>
      <PageHeader
        title={u.display_name ?? u.full_name ?? "User"}
        subtitle={<span className="font-mono text-xs">{u.id}</span>}
        action={<Link href="/admin/users" className="text-sm underline">← All users</Link>}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Profile</h2>
          <dl className="space-y-1 text-sm">
            <Row k="City" v={u.city ?? "—"} />
            <Row k="Role" v={u.role} />
            <Row k="Discoverable" v={u.is_discoverable ? "Yes" : "No (paused)"} />
            <Row k="Verified" v={u.aadhaar_verified ? "Yes" : "No"} />
            <Row k="Reports against" v={String(fraudN ?? 0)} />
            <Row k="Joined" v={<LocalTime iso={u.created_at} kind="datetime" />} />
          </dl>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Actions</h2>
          <UserActions userId={u.id} verified={!!u.aadhaar_verified} activeSanction={active} />
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Verification history</h2>
          {(checks ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No attempts.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {(checks ?? []).map((c: any, i: number) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className={c.status === "verified" ? "text-emerald-600" : "text-red-600"}>
                    {c.status === "verified" ? "Verified" : c.fail_reason ?? "Rejected"}
                  </span>
                  <LocalTime iso={c.created_at} kind="datetime" className="text-muted-foreground" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Sanctions &amp; reports</h2>
          {(sanctions ?? []).length === 0 && (reports ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">None.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {(sanctions ?? []).map((s: any) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <span>
                    {s.kind === "permanent" ? "Ban" : "Suspension"} ({s.source}) — {s.status}
                  </span>
                  <LocalTime iso={s.created_at} kind="datetime" className="text-muted-foreground" />
                </li>
              ))}
              {(reports ?? []).map((r: any) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span>Report: {r.reason} — {r.status}</span>
                  <LocalTime iso={r.created_at} kind="datetime" className="text-muted-foreground" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
