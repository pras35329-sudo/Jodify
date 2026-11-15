import Link from "next/link";
import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "LGBTQ+ rights & options — Jodify",
  description: "General information on legal options for LGBTQ+ couples in India.",
};

const SECTIONS = [
  {
    title: "Where the law stands",
    body: "As of the Supreme Court's 2023 judgment, same-sex marriage is not legally recognised in India, and the Court left changes to Parliament. Same-sex relationships themselves are legal (Section 377 was read down in 2018). Many couples build security through the tools below rather than marriage.",
  },
  {
    title: "Joint bank accounts",
    body: "Two people can open a joint savings account (either-or-survivor mode), so either partner can operate it and the balance passes to the survivor without a will dispute. Banks don't require you to be related.",
  },
  {
    title: "Nominations",
    body: "You can nominate a partner as beneficiary on bank accounts, insurance policies, mutual funds, EPF/PPF and demat accounts. A nominee receives/administers the asset — pair nominations with a will to make your intent clear.",
  },
  {
    title: "Wills",
    body: "A clear, signed, witnessed will lets you leave property to your partner. Registration is optional but adds weight. Without a will, intestate succession laws (which don't recognise a same-sex partner) decide — so a will matters a lot.",
  },
  {
    title: "Power of attorney & health decisions",
    body: "A power of attorney lets your partner act on financial/property matters. For medical situations, a signed authorisation naming your partner as the person to be consulted can help, though hospitals' practices vary.",
  },
  {
    title: "Living together",
    body: "Adults can live together; courts have protected consenting adult live-in relationships. Keep shared-expense records and agreements if you co-own or co-rent.",
  },
];

export default function RightsPage() {
  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold">LGBTQ+ rights &amp; options in India</h1>
          <Button asChild variant="outline" size="sm">
            <Link href="/">Home</Link>
          </Button>
        </div>

        <div className="mb-6 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <Info className="h-4 w-4 shrink-0 text-amber-600" />
          <p>
            This is general awareness information, <strong>not legal advice</strong>.
            Laws change and situations differ — please consult a qualified lawyer for
            your own circumstances.
          </p>
        </div>

        <div className="space-y-4">
          {SECTIONS.map((s) => (
            <Card key={s.title}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{s.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">{s.body}</CardContent>
            </Card>
          ))}
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          Jodify is inclusive by default: the “Life partnership” intent, discreet mode,
          and photo-blur are designed with these realities in mind.
        </p>
      </div>
    </main>
  );
}
