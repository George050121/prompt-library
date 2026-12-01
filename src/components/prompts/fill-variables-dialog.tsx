"use client";

import { useId, useMemo } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useShortcutLabel } from "@/hooks/use-shortcut-label";
import {
  fillTemplateParts,
  type TemplateVariable,
  type VariableValues,
} from "@/lib/prompts/variables";
import { cn } from "@/lib/utils";

import { VariableFields } from "./variable-fields";

/**
 * The form Copy opens for a prompt with {{variables}}: one field per variable,
 * a preview of the result, and buttons to copy it filled in or as written.
 * The values live with the caller, so they're still there the next time.
 */
export function FillVariablesDialog({
  open,
  onOpenChange,
  prompt,
  variables,
  values,
  onValuesChange,
  onCopy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompt: { title: string; body: string };
  variables: TemplateVariable[];
  values: VariableValues;
  onValuesChange: (values: VariableValues) => void;
  /** Copies the text. The dialog closes when the copy works. */
  onCopy: (text: string) => void;
}) {
  const id = useId();
  const formId = `${id}-form`;
  const shortcut = useShortcutLabel("Enter");
  const parts = useMemo(
    () => fillTemplateParts(prompt.body, values),
    [prompt.body, values],
  );
  const blanks = new Set(
    parts.flatMap((part) => (part.kind === "blank" ? [part.name] : [])),
  ).size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>Fill in and copy</DialogTitle>
          <DialogDescription className="break-words">
            Your values replace the variables in &ldquo;{prompt.title}&rdquo;.
            An empty field uses its default, or stays as a variable if it has
            none.
          </DialogDescription>
        </DialogHeader>

        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            onCopy(parts.map((part) => part.text).join(""));
          }}
          onKeyDown={(event) => {
            // Enter adds a line to a value; Cmd/Ctrl+Enter copies.
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}
          className="-mx-4 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 py-1"
        >
          <VariableFields
            variables={variables}
            values={values}
            onValuesChange={onValuesChange}
          />

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id={`${id}-preview`} className="text-sm font-medium">
                Preview
              </h3>
              <p className="text-xs text-muted-foreground">
                {blanks === 0
                  ? "Everything's filled in"
                  : `${blanks} left as ${blanks === 1 ? "a variable" : "variables"}`}
              </p>
            </div>
            {/* The preview region. It scrolls when the prompt is long, so it
                takes focus: keyboard users can then scroll it with the arrow
                keys. */}
            <pre
              tabIndex={0}
              role="region"
              aria-labelledby={`${id}-preview`}
              className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {parts.map((part, index) =>
                part.kind === "text" ? (
                  part.text
                ) : (
                  <mark
                    key={index}
                    className={cn(
                      "rounded-sm",
                      part.kind === "blank"
                        ? "bg-amber-100 text-amber-950 dark:bg-amber-400/20 dark:text-amber-100"
                        : "bg-emerald-100 text-emerald-950 dark:bg-emerald-400/20 dark:text-emerald-100",
                    )}
                  >
                    {part.text}
                  </mark>
                ),
              )}
            </pre>
          </div>
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onCopy(prompt.body)}>
            Copy with variables
          </Button>
          <Button
            type="submit"
            form={formId}
            title={shortcut ? `Copy (${shortcut})` : undefined}
          >
            Copy filled-in prompt
            {shortcut ? (
              <kbd className="ml-1 hidden font-sans text-xs opacity-70 sm:inline">
                {shortcut}
              </kbd>
            ) : null}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
