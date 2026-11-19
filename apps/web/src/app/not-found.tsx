import { HeartCrack } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-secondary/20 p-6 text-center">
      <HeartCrack className="h-12 w-12 text-primary" />
      <h1 className="text-2xl font-bold">We couldn&apos;t find that page</h1>
      <p className="max-w-sm text-muted-foreground">
        The link may be old, or the conversation may have been closed.
      </p>
      <div className="flex gap-2">
        <Button asChild>
          <Link href="/account">Go home</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/chats">Your chats</Link>
        </Button>
      </div>
    </main>
  );
}
