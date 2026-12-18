"use client";

import gsap from "gsap";

export const smashEase = "power3.out";

export function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function reveal(scope: Element, selector: string) {
  if (reducedMotion()) return () => {};
  const context = gsap.context(() => {
    gsap.from(selector, {
      y: 18,
      autoAlpha: 0,
      duration: 0.6,
      stagger: 0.08,
      ease: smashEase,
      clearProps: "opacity,visibility,transform",
    });
  }, scope);
  return () => context.revert();
}

export function liftCard(target: EventTarget | null, y: number) {
  if (!(target instanceof HTMLElement) || reducedMotion()) return;
  gsap.to(target, { y, duration: 0.35, ease: smashEase, overwrite: "auto" });
}
