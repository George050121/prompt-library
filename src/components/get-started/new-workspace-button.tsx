"use client";

import { Users } from "lucide-react";
import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateWorkspace } from "@/components/workspaces/use-create-workspace";
import {
  WORKSPACE_LIMITS,
  workspaceNameSchema,
} from "@/lib/workspaces/schemas";

/**
 * The Get started guide's way to make a workspace (PRO-56): a name, then the
 * new workspace's Members page to invite people. The sidebar's "New
 * workspace" does the same.
 */
export function NewWorkspaceButton({ className }: { className?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startCreating] = useTransition();
  const createWorkspace = useCreateWorkspace();

  function create(form: HTMLFormElement) {
    const parsed = workspaceNameSchema.safeParse(
      new FormData(form).get("name") ?? "",
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Give the workspace a name.");
      return;
    }
    setError(null);
    startCreating(async () => {
      const message = await createWorkspace(parsed.data, () => setOpen(false));
      // Updates after an await need their own transition to stay part of this one.
      if (message) startCreating(() => setError(message));
    });
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Users data-icon="inline-start" aria-hidden />
        Create a workspace
      </Button>
      <Dialog
        open={open}
        disablePointerDismissal={pending}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (!next) setError(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>
              A library your team shares. Next, you’ll get a link to invite
              people.
            </DialogDescription>
          </DialogHeader>
          <form
            id={`${id}-form`}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              create(event.currentTarget);
            }}
            className="flex flex-col gap-2"
          >
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              name="name"
              maxLength={WORKSPACE_LIMITS.name}
              placeholder="Design team"
              autoComplete="off"
              autoFocus
              disabled={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error ? (
              <p
                id={`${id}-error`}
                role="alert"
                className="text-sm text-destructive"
              >
                {error}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            <DialogClose
              render={<Button variant="outline" />}
              disabled={pending}
            >
              Cancel
            </DialogClose>
            <Button type="submit" form={`${id}-form`} disabled={pending}>
              {pending ? "Creating…" : "Create workspace"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
