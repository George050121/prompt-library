"use client";

import { startTransition, useState, useTransition } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * Asks before a change that's hard to undo, such as removing a member, or
 * one others will notice, such as sharing a prompt. If it fails, the dialog
 * stays open with the reason.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pendingLabel,
  variant = "destructive",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The button that goes ahead, such as "Remove". */
  confirmLabel: string;
  /** Its label while it works, such as "Removing…". */
  pendingLabel: string;
  /** "default" for a change that's easy to undo, such as moving something. */
  variant?: "default" | "destructive";
  /**
   * Makes the change. Resolves to an error message, or null once it's done;
   * then the dialog closes.
   */
  onConfirm: () => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startConfirm] = useTransition();

  function confirm() {
    setError(null);
    startConfirm(async () => {
      const message = await onConfirm();
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) setError(message);
        else onOpenChange(false);
      });
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={variant}
            onClick={confirm}
            disabled={pending}
          >
            {pending ? pendingLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
