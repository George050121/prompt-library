"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  historyHref,
  type HistoryParams,
  type HistoryView,
} from "@/lib/prompts/history-params";

import { DiffViewToggle } from "./diff-view-toggle";

/**
 * Picks a version to compare the open one with, and how to show the
 * comparison. Both live in the URL.
 */
export function VersionControls({
  promptId,
  versions,
  selected,
  compare,
  view,
}: {
  promptId: string;
  /** Every version number, newest first. */
  versions: number[];
  selected: number;
  compare: number | null;
  view: HistoryView;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const current = versions[0];
  const href = (params: Partial<HistoryParams>) =>
    historyHref(promptId, { version: selected, view, ...params });

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-sm text-muted-foreground">
          Compare with
        </label>
        <NativeSelect
          id={id}
          value={compare === null ? "" : String(compare)}
          aria-busy={pending || undefined}
          onChange={(event) => {
            const value = event.target.value;
            startTransition(() => {
              router.push(
                href({ compare: value ? Number(value) : undefined }),
                { scroll: false },
              );
            });
          }}
        >
          <NativeSelectOption value="">Nothing</NativeSelectOption>
          {versions
            .filter((version) => version !== selected)
            .map((version) => (
              <NativeSelectOption key={version} value={String(version)}>
                Version {version}
                {version === selected - 1
                  ? " (previous)"
                  : version === current
                    ? " (current)"
                    : ""}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      </div>

      {compare !== null ? (
        <DiffViewToggle
          view={view}
          hrefs={{
            inline: href({ compare, view: "inline" }),
            split: href({ compare, view: "split" }),
          }}
        />
      ) : null}
    </div>
  );
}
