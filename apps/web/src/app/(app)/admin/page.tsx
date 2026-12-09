import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { createAdminClient } from "@/lib/supabase/admin";
import { mlFetch } from "@/lib/ml";

export const metadata = { title: "Admin — Jodify" };
export const dynamic = "force-dynamic";

async function count(admin: any, table: string, build: (q: any) => any): Promise<number> {
  const { count } = await build(admin.from(table).select("id", { count: "exact", head: true }));
  return count ?? 0;
}

export default async function AdminDashboard() {
  const admin = createAdminClient();
  if (!admin) {
    return <p className="text-sm text-muted-foreground">Server not configured.</p>;
  }

  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  const [
    users,
    verified,
    newWeek,
    waitingReview,
    permanentBans,
    openReports,
    queue,
    matches,
    messagesWeek,
  ] = await Promise.all([
    count(admin, "profiles", (q) => q),
    count(admin, "profiles", (q) => q.eq("aadhaar_verified", true)),
    count(admin, "profiles", (q) => q.gte("created_at", weekAgo)),
    count(admin, "user_sanctions", (q) => q.eq("status", "active").eq("kind", "temporary_pending_review")),
    count(admin, "user_sanctions", (q) => q.eq("status", "active").eq("kind", "permanent")),
    count(admin, "reports", (q) => q.in("status", ["open", "reviewing"])),
    count(admin, "moderation_queue", (q) => q.eq("status", "pending")),
    count(admin, "matches", (q) => q),
    count(admin, "messages", (q) => q.gte("created_at", weekAgo)),
  ]);

  let mlUp = false;
  try {
    const r = await mlFetch("/health", { signal: AbortSignal.timeout(3000) });
    mlUp = r.ok;
  } catch {
    mlUp = false;
  }

  const verifiedPct = users ? Math.round((verified / users) * 100) : 0;

  const tiles = [
    { label: "Total users", value: users, href: "/admin/users" },
    { label: "Verified", value: `${verified} (${verifiedPct}%)`, href: "/admin/verifications" },
    { label: "New this week", value: newWeek },
    { label: "Awaiting review", value: waitingReview, href: "/admin/users?filter=sanctioned", alert: waitingReview > 0 },
    { label: "Permanent bans", value: permanentBans },
    { label: "Open reports", value: openReports, href: "/admin/moderation" },
    { label: "Moderation queue", value: queue, href: "/admin/moderation" },
    { label: "Matches", value: matches },
    { label: "Messages (7d)", value: messagesWeek },
    { label: "ML service", value: mlUp ? "Online" : "Offline", alert: !mlUp },
  ];

  return (
    <div>
      <PageHeader title="Admin dashboard" subtitle="Platform health at a glance." />
      {waitingReview > 0 && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
          <strong>{waitingReview}</strong> account{waitingReview === 1 ? "" : "s"} suspended by the safety guard and
          waiting for your review.{" "}
          <Link href="/admin/users?filter=sanctioned" className="underline">
            Review now
          </Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tiles.map((t) => {
          const body = (
            <div
              className={`rounded-xl border bg-card p-4 ${t.alert ? "border-red-400" : ""} ${
                t.href ? "transition hover:bg-accent" : ""
              }`}
            >
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.label}</div>
              <div className={`mt-1 text-2xl font-bold ${t.alert ? "text-red-600 dark:text-red-400" : ""}`}>
                {t.value}
              </div>
            </div>
          );
          return t.href ? (
            <Link key={t.label} href={t.href}>
              {body}
            </Link>
          ) : (
            <div key={t.label}>{body}</div>
          );
        })}
      </div>
    </div>
  );
}
