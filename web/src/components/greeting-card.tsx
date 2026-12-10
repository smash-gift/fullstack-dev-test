"use client";

import { cn } from "cn";

import type { CardStyle, CardTheme } from "@/lib/card-themes";

type GreetingCardProps = {
  theme: CardTheme;
  style: CardStyle;
  relationship: string;
  message: string | null;
  isWriting: boolean;
  flipped: boolean;
  onFlip: () => void;
};

/** A greeting card that turns over in 3D: themed front, handwritten message on the back. */
export function GreetingCard(props: GreetingCardProps) {
  const { flipped, onFlip } = props;
  return (
    <div className="w-full max-w-md perspective-distant">
      <div className="relative aspect-[4/3] w-full">
        <div
          className={cn(
            "absolute inset-0 transition-transform duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)] transform-3d motion-reduce:duration-0",
            flipped && "rotate-y-180",
          )}
        >
          <CardFront {...props} />
          <CardBack {...props} />
        </div>
        <button
          type="button"
          onClick={onFlip}
          aria-label={flipped ? "Show the front of the card" : "Show the message side of the card"}
          className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        />
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">Tap the card to turn it over</p>
    </div>
  );
}

function CardFront({ theme, style, relationship }: GreetingCardProps) {
  const Icon = theme.icon;
  const recipient = relationship.trim() ? `for my ${relationship.trim().toLowerCase()}` : null;

  if (style === "classic") {
    const c = theme.classic;
    return (
      <div
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl p-6 text-center shadow-2xl transition-colors duration-500 backface-hidden",
          c.background,
          c.text,
        )}
      >
        <div
          className={cn(
            "pointer-events-none absolute inset-3 rounded-xl border-4 border-double",
            c.border,
          )}
        />
        <div className={cn("pointer-events-none absolute inset-5 rounded-lg border", c.border)} />
        <Icon aria-hidden className={cn("size-10 stroke-[1.25]", c.accent)} />
        <div className={cn("my-4 h-px w-16 bg-current opacity-40")} />
        <h2 className="font-display text-3xl leading-tight italic">{theme.headline}</h2>
        <div className={cn("my-4 h-px w-16 bg-current opacity-40")} />
        {recipient && (
          <p className="font-display text-sm tracking-[0.25em] uppercase opacity-80">{recipient}</p>
        )}
      </div>
    );
  }

  const m = theme.modern;
  return (
    <div
      className={cn(
        "absolute inset-0 flex flex-col justify-between overflow-hidden rounded-2xl p-7 text-left shadow-2xl transition-colors duration-500 backface-hidden",
        m.background,
        m.text,
      )}
    >
      <div
        className={cn(
          "pointer-events-none absolute -top-16 -right-16 size-56 rounded-full blur-2xl",
          m.ornament,
        )}
      />
      <div
        className={cn(
          "pointer-events-none absolute -bottom-20 -left-10 size-64 rounded-full blur-3xl",
          m.ornament,
        )}
      />
      <div
        className={cn(
          "relative flex size-14 items-center justify-center rounded-2xl backdrop-blur",
          m.accent,
        )}
      >
        <Icon aria-hidden className="size-7" />
      </div>
      <div className="relative">
        <h2 className="text-3xl leading-none font-extrabold tracking-tight text-balance">
          {theme.headline}
        </h2>
        {recipient && <p className="mt-3 text-sm font-medium opacity-85">{recipient}</p>}
      </div>
    </div>
  );
}

function CardBack({ style, relationship, message, isWriting, theme }: GreetingCardProps) {
  const greeting = relationship.trim() ? `Dear ${relationship.trim().toLowerCase()},` : "Dear you,";
  const classic = style === "classic";

  return (
    <div
      className={cn(
        "absolute inset-0 flex rotate-y-180 flex-col overflow-hidden rounded-2xl p-7 text-left shadow-2xl backface-hidden",
        classic ? "bg-[#fbf7ee] text-stone-800" : "bg-white text-zinc-800",
      )}
    >
      {classic ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-3 rounded-xl border",
            theme.classic.border,
          )}
        />
      ) : (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-2",
            theme.modern.background,
          )}
        />
      )}
      {/* Faint writing lines, like stationery. */}
      <div className="pointer-events-none absolute inset-x-7 top-20 bottom-14 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,rgb(0_0_0/0.06)_31px,rgb(0_0_0/0.06)_32px)]" />

      <p className="relative font-hand text-[1.75rem]">{greeting}</p>
      <div className="relative mt-2 flex-1" aria-live="polite">
        {isWriting ? (
          <output className="flex flex-col gap-4 pt-2" aria-label="Writing your message">
            {[90, 75, 82, 40].map((width) => (
              <div
                key={width}
                className="h-3 animate-pulse rounded-full bg-zinc-900/10"
                style={{ width: `${width}%` }}
              />
            ))}
          </output>
        ) : message ? (
          <p
            key={message}
            className="animate-in font-hand text-2xl leading-8 duration-700 fade-in slide-in-from-bottom-1"
          >
            {message}
          </p>
        ) : (
          <p className="pt-1 text-sm text-zinc-500">
            Your message will appear here. Pick an occasion and a relationship, then ask for
            suggestions.
          </p>
        )}
      </div>
      <p className="relative self-end font-hand text-2xl opacity-70">With love</p>
    </div>
  );
}
