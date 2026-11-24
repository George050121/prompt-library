"use client";

import { Star } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { shorten } from "@/lib/format";
import { setPromptFavoriteAction } from "@/lib/prompts/actions";
import { cn } from "@/lib/utils";

const OFFLINE = "Check your connection and try again.";

/**
 * Stars or unstars a prompt. The star changes at once and the change is
 * saved behind it; if saving fails, the star goes back and a toast says why.
 * The page then refreshes, so a Favorites view drops a prompt you unstar.
 */
export function FavoriteButton({
  prompt,
  size = "icon-sm",
}: {
  prompt: { id: string; title: string; isFavorite: boolean };
  /** The prompt's page uses a larger star than cards and rows. */
  size?: "icon-sm" | "icon";
}) {
  const [isFavorite, setOptimistic] = useOptimistic(prompt.isFavorite);
  const [, startTransition] = useTransition();
  const label = isFavorite ? "Remove from favorites" : "Add to favorites";

  function toggle() {
    const next = !isFavorite;
    startTransition(async () => {
      setOptimistic(next);
      const verb = next ? "star" : "unstar";
      try {
        const result = await setPromptFavoriteAction(prompt.id, next);
        if (!result.ok) {
          toast.error(
            result.error === "not_found"
              ? `Couldn't ${verb} “${shorten(prompt.title)}”. It's no longer in your library.`
              : `Couldn't ${verb} “${shorten(prompt.title)}”. Try again.`,
          );
        }
      } catch {
        toast.error(`Couldn't ${verb} “${shorten(prompt.title)}”. ${OFFLINE}`);
      }
    });
  }

  return (
    <Button
      variant="ghost"
      size={size}
      aria-label={`Favorite “${prompt.title}”`}
      aria-pressed={isFavorite}
      title={label}
      onClick={toggle}
      className={cn(!isFavorite && "text-muted-foreground")}
    >
      <Star
        className={cn(isFavorite && "fill-amber-400 text-amber-400")}
        aria-hidden
      />
    </Button>
  );
}
