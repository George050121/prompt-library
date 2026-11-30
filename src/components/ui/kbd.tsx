"use client";

import { cn } from "cn";

import { useModifierKey } from "@/hooks/use-shortcut-label";
import type { ShortcutKey } from "@/lib/shortcuts";

/** One key, as printed on the keyboard. */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[11px] font-medium text-muted-foreground select-none",
        className,
      )}
      {...props}
    />
  );
}

/** How a key is printed: ⌘ and ↩ on Apple devices, Ctrl and Enter elsewhere. */
export function keyLabel(key: ShortcutKey, modifier: "⌘" | "Ctrl"): string {
  if (key === "mod") return modifier;
  if (key === "Enter") return modifier === "⌘" ? "↩" : "Enter";
  return key;
}

/** The keys of a shortcut, such as ⌘ K. Nothing until it's known which device this is. */
export function ShortcutKeys({
  keys,
  className,
}: {
  keys: ShortcutKey[];
  className?: string;
}) {
  const modifier = useModifierKey();
  if (!modifier) return null;
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {keys.map((key) => (
        <Kbd key={key}>{keyLabel(key, modifier)}</Kbd>
      ))}
    </span>
  );
}
