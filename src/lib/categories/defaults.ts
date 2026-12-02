import type { CategoryColor } from "@/lib/category-colors";

/** The categories every new user and workspace starts with, in this order. */
export const DEFAULT_CATEGORIES: { name: string; color: CategoryColor }[] = [
  { name: "Writing", color: "blue" },
  { name: "Coding", color: "violet" },
  { name: "Marketing", color: "amber" },
  { name: "Research", color: "emerald" },
  { name: "Image generation", color: "pink" },
  { name: "Other", color: "gray" },
];
