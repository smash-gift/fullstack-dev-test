import { Gift } from "lucide-react";
import { MessageSuggester } from "@/components/suggester/message-suggester";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:py-16">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Gift className="size-5" aria-hidden />
          <span className="text-sm font-medium">Gift card messages</span>
        </div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Find the right words</h1>
        <p className="text-muted-foreground">
          Pick the occasion and who the gift is for, and we&apos;ll suggest a few short messages for the card.
        </p>
      </header>

      <MessageSuggester />
    </main>
  );
}
