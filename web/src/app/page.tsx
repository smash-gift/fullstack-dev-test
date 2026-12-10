import { GiftMessageSuggester } from "@/components/gift-message-suggester";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10 sm:py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Gift card message suggester</h1>
        <p className="text-sm text-muted-foreground">
          Pick or type an occasion and your relationship with the recipient, and get three short
          messages for the card.
        </p>
      </header>
      <GiftMessageSuggester />
    </main>
  );
}
