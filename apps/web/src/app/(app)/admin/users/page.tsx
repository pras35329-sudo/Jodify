import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Users — Jodify Admin" };
export const dynamic = "force-dynamic";

export default async function AdminUsers({
  searchParams,
}: {
  searchParams: { q?: string; filter?: string };
}) {
  const admin = createAdminClient();
  if (!admin) return <p className="text-sm text-muted-foreground">Server not configured.</p>;

  const q = (searchParams.q ?? "").trim();
  const filter = searchParams.filter ?? "";

  let sanctionedIds: string[] | null = null;
  if (filter === "sanctioned") {
    const { data } = await admin
      .from("user_sanctions")
      .select("user_id")
      .eq("status", "active")
      .eq("kind", "temporary_pending_review");
    sanctionedIds = Array.from(new Set((data ?? []).map((s: any) => s.user_id)));
  }

  let query = admin
    .from("profiles")
    .select("id, display_name, full_name, city, aadhaar_verified, is_discoverable, role, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (q) query = query.or(`display_name.ilike.%${q}%,full_name.ilike.%${q}%,id.eq.${isUuid(q) ? q : NIL}`);
  if (filter === "verified") query = query.eq("aadhaar_verified", true);
  if (filter === "unverified") query = query.eq("aadhaar_verified", false);
  if (sanctionedIds) query = query.in("id", sanctionedIds.length ? sanctionedIds : [NIL]);

  const { data: users } = await query;

  const FILTERS = [
    { key: "", label: "All" },
    { key: "verified", label: "Verified" },
    { key: "unverified", label: "Unverified" },
    { key: "sanctioned", label: "Awaiting review" },
  ];

  return (
    <div>
      <PageHeader title="Users" subtitle="Search by name or paste a user id." />

      <form className="mb-4 flex gap-2" action="/admin/users" method="get">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name or id…"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
        {filter && <input type="hidden" name="filter" value={filter} />}
        <button className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">Search</button>
      </form>

      <div className="mb-4 flex flex-wrap gap-1 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key ? `/admin/users?filter=${f.key}` : "/admin/users"}
            className={`rounded-md px-3 py-1 ${filter === f.key ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">City</th>
              <th className="px-3 py-2">Verified</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Role</th>
            </tr>
          </thead>
          <tbody>
            {(users ?? []).map((u: any) => (
              <tr key={u.id} className="border-t hover:bg-accent/40">
                <td className="px-3 py-2">
                  <Link href={`/admin/users/${u.id}`} className="font-medium underline">
                    {u.display_name ?? u.full_name ?? u.id.slice(0, 8)}
                  </Link>
                </td>
                <td className="px-3 py-2">{u.city ?? "—"}</td>
                <td className="px-3 py-2">{u.aadhaar_verified ? "✓" : "—"}</td>
                <td className="px-3 py-2">{u.is_discoverable ? "Active" : "Paused"}</td>
                <td className="px-3 py-2">{u.role}</td>
              </tr>
            ))}
            {(users ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const NIL = "00000000-0000-0000-0000-000000000000";
function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
