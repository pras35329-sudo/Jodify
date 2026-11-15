import { SurveyForm } from "@/components/research/survey-form";

export const metadata = {
  title: "Marriage Attitudes Survey — Jodify",
  description: "Anonymous research survey on attitudes to marriage.",
};

// Public, no account required — shareable link for classmates.
export default function SurveyPage() {
  return (
    <main className="min-h-dvh bg-secondary/20">
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold">Marriage Attitudes Survey</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Part of a final-year research project on why today&apos;s generation
          hesitates to marry. Anonymous · ~2 minutes.
        </p>
        <SurveyForm />
      </div>
    </main>
  );
}
