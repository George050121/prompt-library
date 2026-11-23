"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { FOLDER_LIMITS } from "@/lib/folders/schemas";

/**
 * A folder name typed in place in the tree, for a new folder or a rename.
 * Enter or clicking away saves, Escape cancels. A name that's empty or didn't
 * change saves nothing. If saving fails, the input stays open with the reason.
 */
export function FolderNameInput({
  label,
  defaultValue = "",
  onSubmit,
  onCancel,
}: {
  /** The input's accessible name, such as "Name for the new folder". */
  label: string;
  defaultValue?: string;
  /** Saves the name. Resolves to an error message, or null once it's saved. */
  onSubmit: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Set once the input is saved or cancelled, so a blur that follows Enter or
  // Escape doesn't do it again.
  const finished = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  function cancel() {
    finished.current = true;
    onCancel();
  }

  function submit() {
    if (finished.current || pending) return;
    const name = ref.current?.value.trim() ?? "";
    if (name === "" || name === defaultValue) return cancel();
    startTransition(async () => {
      const message = await onSubmit(name);
      if (message === null) {
        finished.current = true;
        return;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => setError(message));
      ref.current?.focus();
    });
  }

  return (
    <div className="min-w-0 flex-1 py-0.5">
      <Input
        ref={ref}
        defaultValue={defaultValue}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        aria-busy={pending || undefined}
        readOnly={pending}
        maxLength={FOLDER_LIMITS.name}
        className="h-7 bg-background px-2 text-sm"
        onChange={() => setError(null)}
        onBlur={submit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          } else if (event.key === "Escape") {
            // Don't also close the sidebar on phones, where it's a sheet.
            event.preventDefault();
            event.stopPropagation();
            cancel();
          }
        }}
      />
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="px-1 pt-1 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
