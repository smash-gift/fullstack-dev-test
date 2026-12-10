import type { Metadata } from "next";

import { CardDesigner } from "@/components/card-designer/card-designer";

export const metadata: Metadata = {
  title: "Card designer · Gift card message suggester",
};

export default function CardPage() {
  return (
    <main className="flex w-full flex-1 flex-col bg-[linear-gradient(135deg,var(--background)_0%,#f3f1ff_55%,#ece9ff_100%)]">
      <header className="relative overflow-hidden bg-[linear-gradient(135deg,var(--brand-ink)_0%,var(--primary)_100%)] text-white">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[#a12568]/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-[#60ccf5]/25 blur-3xl" />
        <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-10 sm:py-14">
          <span className="w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
            Card designer
          </span>
          <h1 className="max-w-2xl font-heading text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
            A card for every occasion
          </h1>
          <p className="max-w-xl text-base text-white/80">
            Each occasion has its own design. Ask for message ideas, pick one or write your own, and
            add names to make it yours.
          </p>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:py-14">
        <CardDesigner />
      </div>
    </main>
  );
}
