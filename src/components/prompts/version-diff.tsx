import type { DiffLine, Segment, TextDiff } from "@/lib/prompts/diff";
import { diffWords } from "@/lib/prompts/diff";
import type { HistoryView } from "@/lib/prompts/history-params";
import { cn } from "@/lib/utils";

// Removed text is red and added text green, with the changed words inside an
// edited line a shade darker. Lines are wrapped in <del> and <ins>, and each
// starts with "Removed:" or "Added:" for screen readers, so the colors aren't
// the only way to tell.

const lineStyles = {
  same: "",
  removed: "bg-red-50 text-red-950 dark:bg-red-500/15 dark:text-red-100",
  added:
    "bg-emerald-50 text-emerald-950 dark:bg-emerald-500/15 dark:text-emerald-100",
} as const;

const wordStyles = {
  removed: "rounded-sm bg-red-200/80 dark:bg-red-500/35",
  added: "rounded-sm bg-emerald-200/80 dark:bg-emerald-500/35",
} as const;

function Segments({
  segments,
  kind,
}: {
  segments: Segment[];
  kind: "removed" | "added" | "same";
}) {
  if (segments.length === 0) return " ";
  return segments.map((segment, index) =>
    segment.changed && kind !== "same" ? (
      <span key={index} className={wordStyles[kind]}>
        {segment.text}
      </span>
    ) : (
      segment.text
    ),
  );
}

function LineText({ line }: { line: DiffLine }) {
  const text = <Segments segments={line.segments} kind={line.kind} />;
  if (line.kind === "removed") {
    return (
      <del className="no-underline">
        <span className="sr-only">Removed: </span>
        {text}
      </del>
    );
  }
  if (line.kind === "added") {
    return (
      <ins className="no-underline">
        <span className="sr-only">Added: </span>
        {text}
      </ins>
    );
  }
  return text;
}

const signs = { same: " ", removed: "−", added: "+" } as const;

function Gutter({ children }: { children?: number | string }) {
  return (
    <span
      aria-hidden
      className="px-2 text-right text-muted-foreground/70 tabular-nums select-none"
    >
      {children}
    </span>
  );
}

function InlineDiff({ lines }: { lines: DiffLine[] }) {
  return (
    <div data-view="inline" className="font-mono text-sm leading-relaxed">
      {lines.map((line, index) => (
        <div
          key={index}
          className={cn(
            "grid grid-cols-[2.5rem_2.5rem_1.25rem_minmax(0,1fr)] max-sm:grid-cols-[1.25rem_minmax(0,1fr)]",
            lineStyles[line.kind],
          )}
        >
          <span className="contents max-sm:hidden">
            <Gutter>{line.beforeNumber}</Gutter>
            <Gutter>{line.afterNumber}</Gutter>
          </span>
          <span aria-hidden className="text-center select-none">
            {signs[line.kind]}
          </span>
          <span className="pr-3 break-words whitespace-pre-wrap">
            <LineText line={line} />
          </span>
        </div>
      ))}
    </div>
  );
}

function SplitCell({
  line,
  number,
}: {
  line: DiffLine | null;
  number?: number;
}) {
  if (!line) {
    return <div className="col-span-2 bg-muted/40" />;
  }
  return (
    <>
      <Gutter>{number}</Gutter>
      <span
        className={cn(
          "pr-3 break-words whitespace-pre-wrap",
          lineStyles[line.kind],
        )}
      >
        <LineText line={line} />
      </span>
    </>
  );
}

function SplitDiff({
  diff,
  columns,
}: {
  diff: TextDiff;
  columns?: DiffColumns;
}) {
  return (
    <div
      data-view="split"
      className="grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem_minmax(0,1fr)] font-mono text-sm leading-relaxed"
    >
      {columns ? (
        <div className="contents font-sans text-xs font-medium text-muted-foreground">
          <span className="col-start-2 pb-1">{columns[0]}</span>
          <span className="col-start-4 pb-1">{columns[1]}</span>
        </div>
      ) : null}
      {diff.rows.map((row, index) => (
        <div key={index} className="contents">
          <SplitCell line={row.before} number={row.before?.beforeNumber} />
          <SplitCell line={row.after} number={row.after?.afterNumber} />
        </div>
      ))}
    </div>
  );
}

/** Which text is which in the inline view, where they share one column. */
function InlineLegend({ columns }: { columns: DiffColumns }) {
  return (
    <p className="flex flex-wrap gap-x-4 px-4 pb-1 text-xs font-medium text-muted-foreground">
      <span>
        <span aria-hidden className="text-red-700 dark:text-red-400">
          −{" "}
        </span>
        {columns[0]}
      </span>
      <span>
        <span aria-hidden className="text-emerald-700 dark:text-emerald-400">
          +{" "}
        </span>
        {columns[1]}
      </span>
    </p>
  );
}

/** Names for the older and newer text, such as "Original" and "Optimized". */
export type DiffColumns = [before: string, after: string];

/** "+3 −1 lines": how many lines were added and removed. */
export function DiffStats({ diff }: { diff: TextDiff }) {
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      <span className="text-emerald-700 dark:text-emerald-400">
        +{diff.added}
      </span>{" "}
      <span className="text-red-700 dark:text-red-400">−{diff.removed}</span>{" "}
      {diff.added + diff.removed === 1 ? "line" : "lines"}
    </span>
  );
}

/**
 * The lines of two texts with what changed marked, inline or side by side.
 * Side by side needs room, so small screens always get the inline view.
 */
export function DiffLines({
  diff,
  view,
  columns,
}: {
  diff: TextDiff;
  view: HistoryView;
  columns?: DiffColumns;
}) {
  const inline = (
    <>
      {columns ? <InlineLegend columns={columns} /> : null}
      <InlineDiff lines={diff.lines} />
    </>
  );
  if (view === "inline") return inline;
  return (
    <>
      <div className="max-md:hidden">
        <SplitDiff diff={diff} columns={columns} />
      </div>
      <div className="md:hidden">{inline}</div>
    </>
  );
}

/** The title before and after, when it changed. */
function TitleChange({ before, after }: { before: string; after: string }) {
  const words = diffWords(before, after);
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-b px-4 py-3 text-sm">
      <dt className="text-muted-foreground">Title was</dt>
      <dd className="break-words">
        <del className="no-underline">
          <Segments segments={words.before} kind="removed" />
        </del>
      </dd>
      <dt className="text-muted-foreground">Title is</dt>
      <dd className="break-words">
        <ins className="no-underline">
          <Segments segments={words.after} kind="added" />
        </ins>
      </dd>
    </dl>
  );
}

/**
 * The changes between two versions: their titles, if they differ, then the
 * prompt text inline or side by side.
 */
export function VersionDiff({
  before,
  after,
  diff,
  view,
}: {
  before: { version: number; title: string };
  after: { version: number; title: string };
  diff: TextDiff;
  view: HistoryView;
}) {
  const unchanged =
    diff.added === 0 && diff.removed === 0 && before.title === after.title;
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b bg-muted/40 px-4 py-2 text-sm">
        <span className="font-medium">
          Changes from version {before.version} to version {after.version}
        </span>
        <DiffStats diff={diff} />
      </div>
      {unchanged ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          These versions have the same title and text.
        </p>
      ) : (
        <>
          {before.title !== after.title ? (
            <TitleChange before={before.title} after={after.title} />
          ) : null}
          <div className="py-2">
            <DiffLines diff={diff} view={view} />
          </div>
        </>
      )}
    </div>
  );
}
