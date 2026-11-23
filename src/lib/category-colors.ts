// Categories store a palette token ("blue", "amber"…), not a hex value, so each
// token can have its own light and dark styles. Class names are written out in
// full so Tailwind finds them.

type CategoryStyle = { dot: string; badge: string };

const palette = {
  gray: {
    dot: "bg-zinc-400",
    badge: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  },
  blue: {
    dot: "bg-blue-500",
    badge: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  },
  violet: {
    dot: "bg-violet-500",
    badge:
      "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  },
  amber: {
    dot: "bg-amber-500",
    badge:
      "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  },
  emerald: {
    dot: "bg-emerald-500",
    badge:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  pink: {
    dot: "bg-pink-500",
    badge: "bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300",
  },
  red: {
    dot: "bg-red-500",
    badge: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  },
  orange: {
    dot: "bg-orange-500",
    badge:
      "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  },
  teal: {
    dot: "bg-teal-500",
    badge: "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  },
  indigo: {
    dot: "bg-indigo-500",
    badge:
      "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  },
} satisfies Record<string, CategoryStyle>;

export type CategoryColor = keyof typeof palette;
export const CATEGORY_COLORS = Object.keys(palette) as CategoryColor[];

/** Styles for a category color token. Unknown tokens fall back to gray. */
export function categoryStyle(color: string): CategoryStyle {
  return palette[color as CategoryColor] ?? palette.gray;
}
