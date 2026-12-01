"use client";

import { CircleAlert, RotateCw } from "lucide-react";
import { catchError } from "next/error";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
} from "@/components/ui/sidebar";

import { useReportError } from "./use-report-error";

// Error boundaries for the parts of the app shell that load their own data.
// If one fails, only that part shows a problem, and the rest of the shell and
// the page keep working.

function SidebarSectionError({
  title,
  error,
  retry,
}: {
  title: string;
  error: unknown;
  retry: () => void;
}) {
  const [retrying, startRetry] = useTransition();
  useReportError(error);
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>{title}</SidebarGroupLabel>
      <SidebarGroupContent>
        <div
          role="alert"
          className="flex flex-col items-start gap-1 px-2 py-1 text-xs text-sidebar-foreground/70"
        >
          <p>Couldn’t load {title.toLowerCase()}.</p>
          <Button
            variant="outline"
            size="xs"
            onClick={() => startRetry(retry)}
            disabled={retrying}
          >
            <RotateCw
              data-icon="inline-start"
              aria-hidden
              className={retrying ? "animate-spin" : undefined}
            />
            {retrying ? "Trying again…" : "Try again"}
          </Button>
        </div>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** Wraps a sidebar section (Folders, Categories, Tags) that loads its items. */
export const SidebarSectionBoundary = catchError(
  ({ title }: { title: string }, { error, retry }) => (
    <SidebarSectionError title={title} error={error} retry={retry} />
  ),
);

function UserMenuError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const [retrying, startRetry] = useTransition();
  useReportError(error);
  return (
    <Button
      variant="ghost"
      size="icon"
      className="rounded-full"
      onClick={() => startRetry(retry)}
      disabled={retrying}
      aria-label="Couldn’t load your account. Try again"
      title="Couldn’t load your account. Try again"
    >
      {retrying ? (
        <RotateCw className="animate-spin" aria-hidden />
      ) : (
        <CircleAlert className="text-destructive" aria-hidden />
      )}
    </Button>
  );
}

/** Wraps the account menu in the top bar, which loads the signed-in user. */
export const UserMenuBoundary = catchError(
  (_props: Record<string, unknown>, { error, retry }) => (
    <UserMenuError error={error} retry={retry} />
  ),
);
