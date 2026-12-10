import { CardStudio } from "@/components/card-studio";

export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col bg-[linear-gradient(135deg,var(--background)_0%,#f3f1ff_55%,#ece9ff_100%)]">
      <header className="relative overflow-hidden bg-[linear-gradient(135deg,var(--brand-ink)_0%,var(--primary)_100%)] text-white">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[#a12568]/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-[#60ccf5]/25 blur-3xl" />
        <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-12 sm:py-16">
          <span className="w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
            Card studio
          </span>
          <h1 className="max-w-2xl font-heading text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
            Make every card say something special
          </h1>
          <p className="max-w-xl text-base text-white/80">
            The design follows the occasion. Ask for suggestions, pick the one you like, and turn
            the card over to see it written inside.
          </p>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:py-14">
        <CardStudio />
      </div>
    </main>
  );
}
