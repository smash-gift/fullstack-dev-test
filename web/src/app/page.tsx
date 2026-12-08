import { SuggestionForm } from "@/features/suggestions/components/suggestion-form";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Gift card message suggester</h1>
        <p className="text-muted-foreground">
          Pick an occasion and who it is for, and get a few short messages to copy.
        </p>
      </header>
      <SuggestionForm />
    </main>
  );
}
