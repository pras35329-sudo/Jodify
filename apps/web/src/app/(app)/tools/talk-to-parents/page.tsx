import { redirect } from "next/navigation";

import { TalkToParentsForm } from "@/components/tools/talk-to-parents-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Talk to parents — Jodify" };

export default async function TalkToParentsPage() {
  if (!isSupabaseConfigured) redirect("/login");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Talk to your parents</h1>
            <p className="text-sm text-muted-foreground">
              Respectful talking points for a hard conversation — in English or Hindi.
            </p>
          </div>
        </div>
        <TalkToParentsForm />
      </div>
  );
}
