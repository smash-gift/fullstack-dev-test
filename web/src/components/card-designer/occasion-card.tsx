"use client";

import { cn } from "cn";
import { type CSSProperties, useLayoutEffect, useRef } from "react";

import { cardFont, DEFAULT_SIGN_OFF, type Personalization } from "@/lib/card-fonts";
import type { OccasionDesign } from "@/lib/occasion-designs";

import { Ornament } from "./ornaments";

/**
 * Sizes of the writing on the back, in card widths (cqw), for the handwritten font. Salutation,
 * message and signature share one scale, so they stay in proportion as long messages shrink.
 */
const WRITING = { salutation: 6.6, message: 6.6, signOff: 6.2 };
const MIN_FIT = 0.5;

type OccasionCardProps = {
  design: OccasionDesign;
  relationship: string;
  message: string | null;
  isWriting: boolean;
  /** Names, sign-off and font. Never leave the browser. */
  personalization: Personalization;
  flipped: boolean;
  onFlip: () => void;
};

/**
 * A greeting card that turns over in 3D: the occasion's design and headline on the front, the
 * salutation, message and signature on the back. Sizes follow the card's width (container
 * query units), so it reads the same on a phone and on a desktop.
 */
export function OccasionCard(props: OccasionCardProps) {
  const { flipped, onFlip } = props;
  return (
    <div className="w-full max-w-sm">
      <figure aria-label="Your card" className="relative aspect-[3/4] w-full perspective-distant">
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
          className="absolute inset-0 z-10 cursor-pointer rounded-md focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        />
      </figure>
      <p className="mt-3 text-center text-xs text-muted-foreground">Tap the card to turn it over</p>
    </div>
  );
}

const FACE =
  "@container absolute inset-0 overflow-hidden rounded-md shadow-[0_30px_60px_-25px_rgb(41_14_67/0.45)] transition-colors duration-500 backface-hidden";

/** Faint paper grain. */
function Grain() {
  return (
    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgb(0_0_0/0.035)_1px,transparent_1px)] [background-size:4px_4px]" />
  );
}

function CardFront({ design, personalization }: OccasionCardProps) {
  const to = personalization.to.trim();
  return (
    <div className={FACE} style={{ backgroundColor: design.paper, color: design.ink }}>
      <Grain />
      <div key={design.id} className="absolute inset-0 animate-in duration-700 fade-in">
        <Ornament design={design} />
      </div>
      <div className="relative flex h-full flex-col items-center justify-center px-[12%] text-center">
        <h2
          className={cn(
            "leading-none text-balance",
            design.headlineFont === "script"
              ? "font-script text-[15cqw]"
              : "font-display text-[11.5cqw] italic",
          )}
          style={{ color: design.headlineFont === "script" ? design.accent : design.ink }}
        >
          {design.headline}
        </h2>
        <div className="my-[5cqw] h-px w-[16cqw]" style={{ backgroundColor: design.accent }} />
        <p className="font-display text-[5cqw] italic opacity-85">{design.tagline}</p>
        {to && (
          <p className="mt-[6cqw] font-display text-[3.6cqw] tracking-[0.25em] uppercase opacity-75">
            For {to}
          </p>
        )}
      </div>
    </div>
  );
}

function CardBack({
  design,
  relationship,
  message,
  isWriting,
  personalization,
}: OccasionCardProps) {
  const font = cardFont(personalization.font);
  const from = personalization.from.trim();
  const signOff = personalization.signOff.trim() || DEFAULT_SIGN_OFF;
  const to = personalization.to.trim();
  const salutation = to
    ? `Dear ${to},`
    : relationship.trim()
      ? `Dear ${relationship.trim().toLowerCase()},`
      : "Dear you,";
  const area = useRef<HTMLDivElement>(null);
  const writing = useRef<HTMLDivElement>(null);

  // Long messages shrink the whole writing (salutation, message and signature together) until it
  // fits the card. The scale is a CSS variable, set and measured directly on the elements.
  useLayoutEffect(() => {
    const box = area.current;
    const content = writing.current;
    if (!box || !content) return undefined;
    const fit = () => {
      let scale = 1;
      content.style.setProperty("--fit", String(scale));
      while (content.offsetHeight > box.clientHeight && scale > MIN_FIT) {
        scale -= 0.04;
        content.style.setProperty("--fit", scale.toFixed(2));
      }
    };
    fit();
    // Fit again once a web font loads (its metrics differ from the fallback's) or the card resizes.
    const resize = new ResizeObserver(fit);
    resize.observe(box);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      resize.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the effect measures the writing, so it reruns whenever the writing changes
  }, [message, isWriting, salutation, signOff, from, font.id]);

  // No CSS transitions on the writing: a size that animated would be measured mid-way.
  const size = (cqw: number): CSSProperties => ({
    fontSize: `calc(var(--fit, 1) * ${(cqw * font.scale).toFixed(2)}cqw)`,
  });

  return (
    <div
      className={cn(FACE, "rotate-y-180")}
      style={{ backgroundColor: design.paper, color: design.ink }}
    >
      <Grain />
      {/* A thin frame in the occasion's color: the back stays quiet, so the writing reads. */}
      <div
        className="pointer-events-none absolute inset-[4cqw] rounded-sm border opacity-50"
        style={{ borderColor: design.accent }}
      />
      <div ref={area} className="relative flex h-full items-center px-[12%] py-[14%]">
        <div
          ref={writing}
          className="flex w-full flex-col gap-[1.2em] transition-none"
          style={{ fontFamily: font.family, ...size(WRITING.message) }}
        >
          <p className="leading-tight" style={size(WRITING.salutation)}>
            {salutation}
          </p>
          <div aria-live="polite">
            {isWriting ? (
              <output
                className="flex flex-col items-center gap-[3cqw]"
                aria-label="Writing your message"
              >
                {[92, 78, 60].map((width) => (
                  <span
                    key={width}
                    className="h-[2.4cqw] animate-pulse rounded-full bg-current opacity-15"
                    style={{ width: `${width}%` }}
                  />
                ))}
              </output>
            ) : message ? (
              <p
                key={message}
                className="animate-in text-center leading-[1.3] text-balance fade-in"
                style={size(WRITING.message)}
              >
                {message}
              </p>
            ) : (
              <p className="text-center font-sans text-[3.6cqw] opacity-60">
                Your message will appear here. Pick an occasion and a relationship, then ask for
                suggestions.
              </p>
            )}
          </div>
          <p className="text-center leading-tight" style={size(WRITING.signOff)}>
            {from ? (
              <>
                {signOff},
                <br />
                {from}
              </>
            ) : (
              signOff
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
