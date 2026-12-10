import {
  BabyIcon,
  CakeIcon,
  FlowerIcon,
  GiftIcon,
  GraduationCapIcon,
  HeartIcon,
  type LucideIcon,
  SparklesIcon,
  TreePineIcon,
} from "lucide-react";

export type CardStyle = "modern" | "classic";

export type CardTheme = {
  id: string;
  headline: string;
  icon: LucideIcon;
  /** Front of the card, modern style. */
  modern: { background: string; text: string; accent: string; ornament: string };
  /** Front of the card, classic style. */
  classic: { background: string; text: string; border: string; accent: string };
};

const THEMES: (CardTheme & { match: RegExp })[] = [
  {
    id: "birthday",
    match: /birth|bday|aniversári/i,
    headline: "Happy Birthday",
    icon: CakeIcon,
    modern: {
      background: "bg-gradient-to-br from-fuchsia-500 via-pink-500 to-orange-400",
      text: "text-white",
      accent: "bg-white/20",
      ornament: "bg-yellow-300/40",
    },
    classic: {
      background: "bg-[#fdf6ec]",
      text: "text-rose-900",
      border: "border-rose-800/40",
      accent: "text-rose-700",
    },
  },
  {
    id: "wedding",
    match: /wedd|marri|engag|casament/i,
    headline: "Happily Ever After",
    icon: HeartIcon,
    modern: {
      background: "bg-gradient-to-br from-stone-100 via-rose-50 to-amber-100",
      text: "text-stone-800",
      accent: "bg-stone-800/10",
      ornament: "bg-amber-300/40",
    },
    classic: {
      background: "bg-[#fbf8f1]",
      text: "text-stone-800",
      border: "border-amber-700/50",
      accent: "text-amber-700",
    },
  },
  {
    id: "thanks",
    match: /thank|grat|obrigad/i,
    headline: "Thank You",
    icon: GiftIcon,
    modern: {
      background: "bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500",
      text: "text-white",
      accent: "bg-white/20",
      ornament: "bg-lime-200/40",
    },
    classic: {
      background: "bg-[#f6f7f0]",
      text: "text-emerald-950",
      border: "border-emerald-800/40",
      accent: "text-emerald-700",
    },
  },
  {
    id: "graduation",
    match: /grad|formatur|diploma/i,
    headline: "Congratulations, Graduate",
    icon: GraduationCapIcon,
    modern: {
      background: "bg-gradient-to-br from-indigo-700 via-blue-700 to-sky-500",
      text: "text-white",
      accent: "bg-white/15",
      ornament: "bg-amber-300/40",
    },
    classic: {
      background: "bg-[#f4f3ef]",
      text: "text-indigo-950",
      border: "border-indigo-900/40",
      accent: "text-amber-700",
    },
  },
  {
    id: "baby",
    match: /baby|bebê|bebe|newborn|shower/i,
    headline: "Welcome, Little One",
    icon: BabyIcon,
    modern: {
      background: "bg-gradient-to-br from-sky-200 via-indigo-100 to-pink-200",
      text: "text-slate-800",
      accent: "bg-white/50",
      ornament: "bg-white/60",
    },
    classic: {
      background: "bg-[#f7f9fc]",
      text: "text-slate-800",
      border: "border-sky-700/30",
      accent: "text-sky-700",
    },
  },
  {
    id: "anniversary",
    match: /anniv|years together|bodas/i,
    headline: "Happy Anniversary",
    icon: HeartIcon,
    modern: {
      background: "bg-gradient-to-br from-rose-700 via-red-600 to-rose-400",
      text: "text-white",
      accent: "bg-white/15",
      ornament: "bg-rose-200/40",
    },
    classic: {
      background: "bg-[#fcf5f3]",
      text: "text-rose-950",
      border: "border-rose-900/40",
      accent: "text-rose-700",
    },
  },
  {
    id: "mothers-day",
    match: /mother|mom|mum|mães|maes/i,
    headline: "For You, Mom",
    icon: FlowerIcon,
    modern: {
      background: "bg-gradient-to-br from-rose-300 via-pink-200 to-violet-200",
      text: "text-rose-950",
      accent: "bg-white/40",
      ornament: "bg-white/50",
    },
    classic: {
      background: "bg-[#fdf7f5]",
      text: "text-rose-950",
      border: "border-rose-700/40",
      accent: "text-rose-600",
    },
  },
  {
    id: "holiday",
    match: /christmas|xmas|holiday|natal/i,
    headline: "Season's Greetings",
    icon: TreePineIcon,
    modern: {
      background: "bg-gradient-to-br from-emerald-800 via-green-700 to-red-700",
      text: "text-white",
      accent: "bg-white/15",
      ornament: "bg-amber-200/40",
    },
    classic: {
      background: "bg-[#f8f6ef]",
      text: "text-emerald-950",
      border: "border-red-800/40",
      accent: "text-red-700",
    },
  },
];

const DEFAULT_THEME: CardTheme = {
  id: "default",
  headline: "With Best Wishes",
  icon: SparklesIcon,
  modern: {
    background: "bg-gradient-to-br from-[#290e43] via-[#4a1a78] to-[#6a23a9]",
    text: "text-white",
    accent: "bg-white/15",
    ornament: "bg-[#a12568]/50",
  },
  classic: {
    background: "bg-[#fbfaff]",
    text: "text-[#290e43]",
    border: "border-[#6a23a9]/40",
    accent: "text-[#6a23a9]",
  },
};

/** Picks a card design from whatever the person typed or chose as the occasion. */
export function themeForOccasion(occasion: string): CardTheme {
  const text = occasion.trim();
  if (!text) return DEFAULT_THEME;
  const theme = THEMES.find((candidate) => candidate.match.test(text));
  if (theme) return theme;
  // Unknown occasion: neutral design, the person's own words as the headline.
  return { ...DEFAULT_THEME, headline: text.replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()) };
}
