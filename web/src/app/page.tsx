import { CardDesigner } from "@/components/card-designer/card-designer";

export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
          <span className="font-editorial text-lg tracking-tight">
            Card <span className="italic">studio</span>
          </span>
          <span className="text-xs text-muted-foreground">Gift card messages</span>
        </div>
      </header>
      <div className="mx-auto w-full max-w-6xl px-5">
        <section className="grid gap-4 py-12 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:items-end lg:gap-14">
          <h1 className="font-editorial text-[2.6rem] leading-[1.02] font-normal tracking-tight text-balance sm:text-6xl">
            The right words, <span className="italic">on the right card.</span>
          </h1>
          <p className="max-w-md text-[0.95rem] leading-relaxed text-muted-foreground">
            Choose the occasion and who it is for. We suggest three short messages; keep one, ask
            for others, or write your own. The card is designed for the occasion.
          </p>
        </section>
        <div className="border-t border-border pt-10 pb-16 sm:pt-12">
          <CardDesigner />
        </div>
      </div>
    </main>
  );
}
