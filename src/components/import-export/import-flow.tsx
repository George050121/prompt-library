"use client";

import { cn } from "cn";
import { FileUp, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { pluralize, shorten } from "@/lib/format";
import {
  andList,
  type DuplicateOption,
  folderPathLabel,
  IMPORT_LIMITS,
  type ImportBundle,
  type ImportPreview,
  type ImportResult,
  importSummary,
} from "@/lib/import-export/format";
import {
  IMPORT_FILE_TYPES,
  type ParsedImport,
  parseImportFiles,
  parsePastedText,
  type PasteSplit,
} from "@/lib/import-export/parse";

// The import page: choose files or paste text, see what it would add, decide
// what happens to titles that are taken, and import. Files are read here, so
// the preview shows what can't be imported before anything is sent.

type Source = "files" | "paste";

/** What's being imported, read and checked. */
type Reading = { parsed: ParsedImport; from: string };

const chip = cn(
  "inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-sm transition-colors select-none hover:bg-muted",
  "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground",
  "has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
);

const megabytes = (bytes: number) =>
  `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

const TOO_BIG = `Import up to ${megabytes(IMPORT_LIMITS.bytes)} at a time.`;

const OFFLINE =
  "Couldn’t reach the server. Check your connection and try again.";

/** Whether a bundle adds anything at all. */
const hasContent = (bundle: ImportBundle) =>
  bundle.prompts.length > 0 ||
  bundle.folders.length > 0 ||
  bundle.categories.length > 0 ||
  bundle.tags.length > 0;

async function post<T>(
  url: string,
  body: unknown,
  fallback: string,
): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: data as T };
    const message = (data as { message?: unknown } | null)?.message;
    return {
      ok: false,
      message: typeof message === "string" ? message : fallback,
    };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export function ImportFlow() {
  const id = useId();
  const router = useRouter();
  const [, startNavigation] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  // Counts requests, so an answer for one that was replaced is ignored.
  const request = useRef(0);

  const [source, setSource] = useState<Source>("files");
  const [pasted, setPasted] = useState("");
  const [split, setSplit] = useState<PasteSplit>("none");
  const [dragging, setDragging] = useState(false);
  const [chooseError, setChooseError] = useState<string | null>(null);

  const [reading, setReading] = useState<Reading | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState<"checking" | "importing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateOption>("skip");

  function startOver() {
    request.current++;
    setReading(null);
    setPreview(null);
    setBusy(null);
    setError(null);
  }

  // When the page is hidden, forget the preview: the library may change
  // before it's shown again, and a finished import mustn't be offered twice.
  useLayoutEffect(() => {
    const requests = request;
    return () => {
      requests.current++;
      setReading(null);
      setPreview(null);
      setBusy(null);
      setError(null);
      setChooseError(null);
    };
  }, []);

  async function check(next: Reading) {
    const current = ++request.current;
    setReading(next);
    setPreview(null);
    setError(null);
    setDuplicates("skip");
    if (next.parsed.error || !hasContent(next.parsed.bundle)) {
      setBusy(null);
      return;
    }
    setBusy("checking");
    const result = await post<ImportPreview>(
      "/api/import/preview",
      next.parsed.bundle,
      "Couldn’t check your library. Try again.",
    );
    if (current !== request.current) return;
    setBusy(null);
    if (result.ok) setPreview(result.data);
    else setError(result.message);
  }

  async function readFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (fileInput.current) fileInput.current.value = "";
    if (files.length === 0) return;
    setChooseError(null);
    const size = files.reduce((sum, file) => sum + file.size, 0);
    if (size > IMPORT_LIMITS.bytes) {
      setChooseError(
        `${files.length === 1 ? "This file is" : "These files are"} ${megabytes(size)}. ${TOO_BIG}`,
      );
      return;
    }
    const texts = await Promise.all(
      files.map(async (file) => ({ name: file.name, text: await file.text() })),
    );
    await check({
      parsed: parseImportFiles(texts),
      from: files.length === 1 ? files[0]!.name : `${files.length} files`,
    });
  }

  async function previewPasted() {
    setChooseError(null);
    if (!pasted.trim()) {
      setChooseError("Paste the text to import first.");
      return;
    }
    if (new TextEncoder().encode(pasted).length > IMPORT_LIMITS.bytes) {
      setChooseError(
        `That’s more than ${megabytes(IMPORT_LIMITS.bytes)}. ${TOO_BIG}`,
      );
      return;
    }
    await check({
      parsed: parsePastedText(pasted, split),
      from: "Pasted text",
    });
  }

  async function runImport() {
    if (!reading || !preview) return;
    const current = ++request.current;
    setBusy("importing");
    setError(null);
    const result = await post<ImportResult>(
      "/api/import",
      { bundle: reading.parsed.bundle, duplicates },
      "The import didn’t work, and nothing was changed. Try again.",
    );
    if (current !== request.current) return;
    if (!result.ok) {
      setBusy(null);
      setError(result.message);
      return;
    }
    toast.success(importSummary(result.data));
    setPasted("");
    startNavigation(() => {
      router.push("/");
      router.refresh();
    });
  }

  if (reading) {
    return (
      <Preview
        id={id}
        reading={reading}
        preview={preview}
        busy={busy}
        error={error}
        duplicates={duplicates}
        onDuplicatesChange={setDuplicates}
        onRetry={() => void check(reading)}
        onImport={() => void runImport()}
        onStartOver={startOver}
      />
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Import from</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["files", "Files"],
              ["paste", "Pasted text"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={chip}>
              <input
                type="radio"
                name={`${id}-source`}
                value={value}
                checked={source === value}
                onChange={() => {
                  setSource(value);
                  setChooseError(null);
                }}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {source === "files" ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void readFiles(event.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center gap-4 rounded-xl border border-dashed p-8 text-center transition-colors",
            dragging && "border-primary bg-primary/5",
          )}
        >
          <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
            <FileUp className="size-6 text-muted-foreground" aria-hidden />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Drop files here</p>
            <p
              id={`${id}-files-hint`}
              className="max-w-md text-sm text-muted-foreground"
            >
              A Prompt Library export (.json), or Markdown and text files (.md,
              .txt) with a prompt in each. Up to{" "}
              {megabytes(IMPORT_LIMITS.bytes)}.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => fileInput.current?.click()}
            aria-describedby={`${id}-files-hint`}
          >
            Choose files
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={IMPORT_FILE_TYPES.join(",")}
            onChange={(event) => void readFiles(event.target.files)}
            className="hidden"
            tabIndex={-1}
            aria-hidden
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label htmlFor={`${id}-text`} className="font-medium">
            Text to import
          </label>
          <Textarea
            id={`${id}-text`}
            value={pasted}
            onChange={(event) => {
              setPasted(event.target.value);
              setChooseError(null);
            }}
            placeholder="Paste a prompt, or several, here."
            className="min-h-48 font-mono"
            aria-invalid={!!chooseError}
            aria-describedby={chooseError ? `${id}-choose-error` : undefined}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-medium">Make it</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["none", "One prompt"],
                  ["headings", "A prompt for each # heading"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className={chip}>
                  <input
                    type="radio"
                    name={`${id}-split`}
                    value={value}
                    checked={split === value}
                    onChange={() => setSplit(value)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {split === "none"
                ? "Its first line becomes its title."
                : "Each line that starts with “# ” begins a new prompt, and becomes its title."}
            </p>
          </fieldset>
          <Button className="w-fit" onClick={() => void previewPasted()}>
            Preview
          </Button>
        </div>
      )}

      {chooseError ? (
        <p
          id={`${id}-choose-error`}
          role="alert"
          className="text-sm text-destructive"
        >
          {chooseError}
        </p>
      ) : null}
    </div>
  );
}

const SHOWN_PROMPTS = 100;
const SHOWN_PROBLEMS = 20;

const DUPLICATE_CHOICES: {
  value: DuplicateOption;
  label: string;
  description: (example: string) => string;
  badge: string;
}[] = [
  {
    value: "skip",
    label: "Skip them",
    description: () => "Keep the prompts you have, and leave these out.",
    badge: "Skipped",
  },
  {
    value: "rename",
    label: "Import them with a number added",
    description: (example) => `Such as “${example} (2)”.`,
    badge: "Gets a number",
  },
  {
    value: "replace",
    label: "Replace the prompts you have",
    description: () => "Their old text stays in each prompt’s history.",
    badge: "Replaces yours",
  },
];

/** Up to `max` names, then how many more. */
function someOf(names: string[], max = 8): string {
  return names.length > max
    ? `${names.slice(0, max).join(", ")} and ${names.length - max} more`
    : andList(names);
}

function Preview({
  id,
  reading: { parsed, from },
  preview,
  busy,
  error,
  duplicates,
  onDuplicatesChange,
  onRetry,
  onImport,
  onStartOver,
}: {
  id: string;
  reading: Reading;
  preview: ImportPreview | null;
  busy: "checking" | "importing" | null;
  error: string | null;
  duplicates: DuplicateOption;
  onDuplicatesChange: (option: DuplicateOption) => void;
  onRetry: () => void;
  onImport: () => void;
  onStartOver: () => void;
}) {
  const { bundle, problems } = parsed;
  const duplicated = new Map(
    (preview?.duplicates ?? []).map((duplicate) => [
      duplicate.index,
      duplicate,
    ]),
  );
  const choice = DUPLICATE_CHOICES.find(({ value }) => value === duplicates)!;
  const count =
    bundle.prompts.length - (duplicates === "skip" ? duplicated.size : 0);
  const adds = preview
    ? preview.newFolders.length +
      preview.newCategories.length +
      preview.newTags.length
    : 0;
  const nothing = preview ? count === 0 && adds === 0 : !hasContent(bundle);
  const canImport = !!preview && busy === null && !nothing;
  const firstDuplicate = preview?.duplicates[0];

  return (
    <section
      aria-labelledby={`${id}-preview`}
      className="flex max-w-3xl flex-col gap-5"
    >
      <div className="space-y-1">
        <h2 id={`${id}-preview`} className="text-lg font-semibold">
          Preview
        </h2>
        <p className="text-sm text-muted-foreground">
          {from}: {pluralize(bundle.prompts.length, "prompt")}
          {problems.length > 0
            ? `, and ${problems.length} can’t be imported`
            : ""}
          .
        </p>
      </div>

      {parsed.error ? (
        <p role="alert" className="text-sm text-destructive">
          {parsed.error}
        </p>
      ) : null}

      {busy === "checking" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking what’s already in your library…
        </p>
      ) : null}

      {preview && adds > 0 ? (
        <div className="space-y-2 rounded-xl border p-4">
          <h3 className="text-sm font-medium">Also adds to your library</h3>
          <dl className="space-y-1 text-sm">
            {(
              [
                ["Folders", preview.newFolders.map(folderPathLabel)],
                ["Categories", preview.newCategories],
                ["Tags", preview.newTags.map((name) => `#${name}`)],
              ] as const
            )
              .filter(([, names]) => names.length > 0)
              .map(([label, names]) => (
                <div key={label} className="flex gap-2">
                  <dt className="w-24 shrink-0 text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="min-w-0 break-words">{someOf(names)}</dd>
                </div>
              ))}
          </dl>
        </div>
      ) : null}

      {firstDuplicate ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">
            {duplicated.size === 1
              ? "1 prompt has the same title as one already in its folder"
              : `${duplicated.size.toLocaleString("en-US")} prompts have the same title as one already in their folder`}
          </legend>
          {DUPLICATE_CHOICES.map(({ value, label, description }) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50",
                "has-checked:border-primary has-checked:bg-primary/5",
                "has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
              )}
            >
              <input
                type="radio"
                name={`${id}-duplicates`}
                value={value}
                checked={duplicates === value}
                onChange={() => onDuplicatesChange(value)}
                className="mt-1 accent-primary"
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">
                  {description(shorten(firstDuplicate.title, 40))}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {problems.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <h3 className="flex items-center gap-2 font-medium">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {problems.length === 1
              ? "This won’t be imported"
              : "These won’t be imported"}
          </h3>
          <ul className="list-disc space-y-1 pl-5">
            {problems.slice(0, SHOWN_PROBLEMS).map((problem, index) => (
              <li key={index} className="break-words">
                {problem}
              </li>
            ))}
          </ul>
          {problems.length > SHOWN_PROBLEMS ? (
            <p>And {problems.length - SHOWN_PROBLEMS} more.</p>
          ) : null}
        </div>
      ) : null}

      {bundle.prompts.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Prompts</h3>
          <ul className="divide-y rounded-xl border">
            {bundle.prompts.slice(0, SHOWN_PROMPTS).map((prompt, index) => {
              const details = [
                prompt.folder ? folderPathLabel(prompt.folder) : "No folder",
                prompt.category,
                ...(prompt.tags ?? []).map((name) => `#${name}`),
              ].filter(Boolean);
              return (
                <li key={index} className="space-y-0.5 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">
                      {prompt.title}
                    </span>
                    {duplicated.has(index) ? (
                      <Badge
                        variant="outline"
                        className="border-amber-300 text-amber-800 dark:border-amber-500/40 dark:text-amber-300"
                      >
                        {choice.badge}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {details.join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>
          {bundle.prompts.length > SHOWN_PROMPTS ? (
            <p className="text-sm text-muted-foreground">
              And{" "}
              {(bundle.prompts.length - SHOWN_PROMPTS).toLocaleString("en-US")}{" "}
              more.
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-destructive">{error}</p>
          {!preview ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button onClick={onImport} disabled={!canImport}>
          {busy === "importing"
            ? "Importing…"
            : nothing
              ? "Nothing to import"
              : count > 0
                ? `Import ${pluralize(count, "prompt")}`
                : "Import"}
        </Button>
        <Button
          variant="outline"
          onClick={onStartOver}
          disabled={busy === "importing"}
        >
          Choose something else
        </Button>
      </div>
    </section>
  );
}
