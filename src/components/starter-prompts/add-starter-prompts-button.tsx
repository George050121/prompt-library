"use client";

import { LoaderCircle, PackagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { addStarterPromptsAction } from "@/lib/starter-prompts/actions";
import { starterSummary } from "@/lib/starter-prompts/summary";

/**
 * Adds the starter prompts (PRO-48) to the library, then shows them on the
 * library page. Ones already there are skipped.
 */
export function AddStarterPromptsButton({
  variant = "default",
}: {
  variant?: "default" | "outline";
}) {
  const router = useRouter();
  const [adding, startTransition] = useTransition();

  function add() {
    startTransition(async () => {
      try {
        const result = await addStarterPromptsAction();
        if (!result.ok) {
          toast.error("Couldn’t add the starter prompts. Try again.");
          return;
        }
        toast.success(starterSummary(result.data));
        router.push("/");
      } catch {
        toast.error(
          "Couldn’t add the starter prompts. Check your connection and try again.",
        );
      }
    });
  }

  return (
    <Button variant={variant} onClick={add} disabled={adding}>
      {adding ? (
        <LoaderCircle
          data-icon="inline-start"
          className="animate-spin"
          aria-hidden
        />
      ) : (
        <PackagePlus data-icon="inline-start" aria-hidden />
      )}
      {adding ? "Adding starter prompts…" : "Add starter prompts"}
    </Button>
  );
}
