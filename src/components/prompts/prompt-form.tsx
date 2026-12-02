"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import { OptimizeButton } from "@/components/optimizations/optimize-button";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useShortcutLabel } from "@/hooks/use-shortcut-label";
import { pluralize, shorten } from "@/lib/format";
import { setLeaveGuard } from "@/lib/leave-guard";
import { optimizationHref } from "@/lib/optimizations/paths";
import { versionNote } from "@/lib/optimizations/schemas";
import { createPromptAction, updatePromptAction } from "@/lib/prompts/actions";
import {
  changesContent,
  emptyFormValues,
  estimateTokens,
  hasChanges,
  type PromptFormOptions,
  type PromptFormValues,
  toCreateInput,
  toUpdateInput,
} from "@/lib/prompts/form-values";
import {
  createPromptSchema,
  type FieldErrors,
  fieldErrorsFrom,
  PROMPT_LIMITS,
  updatePromptSchema,
} from "@/lib/prompts/schemas";
import { findVariables } from "@/lib/prompts/variables";
import { cn } from "@/lib/utils";

import { TagInput } from "./tag-input";
import { TemplateText } from "./template-text";

const LEAVE_MESSAGE = "Leave without saving? Your changes will be lost.";

// Fields in the order they appear, for focusing the first one with an error.
const FIELD_ORDER = [
  "title",
  "body",
  "description",
  "note",
  "folderId",
  "categoryId",
  "tagIds",
] as const;

type PromptFormProps = {
  options: PromptFormOptions;
  /** Where Cancel goes. */
  cancelHref: string;
} & (
  | {
      promptId?: undefined;
      initialValues?: undefined;
      /** The folder a new prompt starts in, such as the one it was created from. */
      defaultFolderId?: string;
      /**
       * The workspace a new prompt goes in, or none for the user's own
       * library. `options` are that library's.
       */
      workspaceId?: string;
      aiReady?: undefined;
      suggestion?: undefined;
    }
  | {
      promptId: string;
      initialValues: PromptFormValues;
      defaultFolderId?: undefined;
      workspaceId?: undefined;
      /** Whether the AI features are set up, for the Optimize button. */
      aiReady?: boolean;
      /**
       * A pending suggestion from Claude to start from instead of the saved
       * text. Saving accepts it, as a new version marked as optimized.
       */
      suggestion?: { id: string; body: string; summary: string };
    }
);

/**
 * Creates a prompt, or edits one when given its ID and current values. Saving
 * opens the prompt's page. Editing the title or text saves a new version.
 *
 * Next.js keeps recently visited pages alive in the background, so a draft
 * survives a trip to another page and back. The form resets itself once it's
 * saved or deliberately abandoned, so it doesn't come back stale.
 */
export function PromptForm({
  options,
  cancelHref,
  promptId,
  initialValues,
  defaultFolderId,
  workspaceId,
  aiReady = false,
  suggestion,
}: PromptFormProps) {
  const isEdit = promptId !== undefined;
  const router = useRouter();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const highlightsRef = useRef<HTMLDivElement>(null);

  // Fixed for the life of the form. The edit page gives the form a new key when
  // the prompt changes, and the new prompt page when the starting folder
  // changes, which starts a fresh form with the new values.
  const [initial] = useState(
    () =>
      initialValues ?? {
        ...emptyFormValues,
        folderId: defaultFolderId ?? "",
      },
  );
  // Where editing starts: the saved values, or Claude's suggestion with its
  // summary as the note. Changes are still measured against the saved values.
  const [start] = useState(() =>
    suggestion
      ? {
          ...initial,
          body: suggestion.body,
          note: versionNote(suggestion.summary),
        }
      : initial,
  );
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();
  const resetOnHide = useRef(false);

  const canSave = !isEdit || hasChanges(initial, values);
  const unsaved =
    !saved && (hasChanges(initial, values) || values.note.trim() !== "");
  const newVersion = !isEdit || changesContent(initial, values);

  function setField<K extends keyof PromptFormValues>(
    key: K,
    value: PromptFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) =>
      current[key] ? { ...current, [key]: undefined } : current,
    );
  }

  function showErrors(fieldErrors: FieldErrors) {
    setErrors(fieldErrors);
    const first = FIELD_ORDER.find((key) => fieldErrors[key]?.length);
    if (first) {
      formRef.current
        ?.querySelector<HTMLElement>(`[data-field="${first}"]`)
        ?.focus();
    }
  }

  function save() {
    if (isPending || saved || !canSave) return;
    const input = isEdit
      ? {
          ...toUpdateInput(initial, values),
          ...(suggestion && { optimizationId: suggestion.id }),
        }
      : { ...toCreateInput(values), ...(workspaceId && { workspaceId }) };
    const parsed = (isEdit ? updatePromptSchema : createPromptSchema).safeParse(
      input,
    );
    if (!parsed.success) {
      showErrors(fieldErrorsFrom(parsed.error));
      return;
    }

    setFormError(null);
    startTransition(async () => {
      try {
        const result = isEdit
          ? await updatePromptAction(promptId, input)
          : await createPromptAction(input);
        if (result.ok) {
          setSaved(true);
          resetOnHide.current = true;
          const title = shorten(result.data.title);
          toast.success(isEdit ? `Saved “${title}”` : `Created “${title}”`);
          router.push(`/prompts/${result.data.id}`);
        } else if (result.error === "invalid") {
          showErrors(result.fieldErrors);
        } else {
          setFormError(
            "This prompt no longer exists. It may have been deleted.",
          );
        }
      } catch {
        setFormError(
          "Couldn't save the prompt. Check your connection and try again.",
        );
      }
    });
  }

  // When the page is hidden after a save or a confirmed "leave", start over, so
  // coming back to it doesn't show the old draft.
  useLayoutEffect(() => {
    return () => {
      if (!resetOnHide.current) return;
      resetOnHide.current = false;
      setValues(start);
      setErrors({});
      setFormError(null);
      setSaved(false);
    };
  }, [start]);

  // Warn before leaving with unsaved changes: closing or reloading the tab, and
  // following a link inside the app. Browser Back isn't caught, but the draft is
  // kept, so going forward again brings it back.
  useEffect(() => {
    if (!unsaved) return;

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    function onClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if (
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download")
      )
        return;
      const url = new URL(link.href);
      // Other sites unload the page, which onBeforeUnload covers.
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }
      if (window.confirm(LEAVE_MESSAGE)) {
        resetOnHide.current = true;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    // Capture on window runs before Next.js's link handling.
    window.addEventListener("click", onClick, true);
    // Keyboard shortcuts and the command palette ask the same question.
    const releaseGuard = setLeaveGuard(() => {
      if (!window.confirm(LEAVE_MESSAGE)) return false;
      resetOnHide.current = true;
      return true;
    });
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
      releaseGuard();
    };
  }, [unsaved]);

  // Cmd/Ctrl+S saves instead of opening the browser's "Save page" dialog.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The editor grows with its content. Browsers with `field-sizing: content`
  // do that in CSS; others get their height set here.
  useLayoutEffect(() => {
    const textarea = bodyRef.current;
    if (!textarea || window.CSS?.supports("field-sizing", "content")) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight + 2}px`;
  }, [values.body]);

  const ids = {
    title: `${id}-title`,
    body: `${id}-body`,
    bodyCount: `${id}-body-count`,
    optimizeHint: `${id}-optimize-hint`,
    description: `${id}-description`,
    note: `${id}-note`,
    folder: `${id}-folder`,
    tags: `${id}-tags`,
    category: `${id}-category`,
  };
  const error = (key: keyof PromptFormValues) => errors[key]?.[0];
  const errorId = (key: keyof PromptFormValues) =>
    error(key) ? `${id}-${key}-error` : undefined;
  const describedBy = (...ids: (string | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;

  const bodyLength = values.body.length;
  const overLimit = bodyLength > PROMPT_LIMITS.body;
  const variableCount = useMemo(
    () => findVariables(values.body).length,
    [values.body],
  );

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="flex flex-1 flex-col gap-6"
    >
      {suggestion ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <Sparkles
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span>
            This is Claude&apos;s suggestion. Change anything you like, and
            saving accepts it as a new version.
          </span>
          <Link
            href={optimizationHref(promptId, suggestion.id)}
            className="underline underline-offset-4 hover:text-foreground"
          >
            Back to the suggestion
          </Link>
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Field data-invalid={!!error("title")}>
            <FieldLabel htmlFor={ids.title}>Title</FieldLabel>
            <Input
              id={ids.title}
              data-field="title"
              value={values.title}
              onChange={(event) => setField("title", event.target.value)}
              placeholder="Follow-up email after a meeting"
              required
              autoComplete="off"
              aria-invalid={!!error("title")}
              aria-describedby={errorId("title")}
            />
            <FieldError id={errorId("title")}>{error("title")}</FieldError>
          </Field>

          <Field data-invalid={!!error("body")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabel htmlFor={ids.body}>Prompt</FieldLabel>
              {isEdit ? (
                <div className="flex items-center gap-2">
                  {!aiReady || unsaved ? (
                    <span
                      id={ids.optimizeHint}
                      className="text-xs text-muted-foreground"
                    >
                      {!aiReady
                        ? "AI features aren't set up"
                        : "Save your changes to optimize"}
                    </span>
                  ) : null}
                  {/* Optimizes the saved version, so it's off while there are unsaved changes. */}
                  <OptimizeButton
                    promptId={promptId}
                    bodyLength={initial.body.length}
                    ready={aiReady}
                    disabled={unsaved}
                    describedBy={
                      !aiReady || unsaved ? ids.optimizeHint : undefined
                    }
                    size="sm"
                  />
                </div>
              ) : null}
            </div>
            {/*
              Variables are highlighted by a copy of the text behind the editor:
              same font, padding and wrapping, with the text itself transparent
              and only the {{variables}} given a background.
            */}
            <div className="grid">
              <div
                ref={highlightsRef}
                aria-hidden
                className="pointer-events-none col-start-1 row-start-1 overflow-hidden rounded-lg border border-transparent px-2.5 py-2 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-transparent"
              >
                <TemplateText
                  text={values.body}
                  markClassName="text-transparent"
                />
              </div>
              <Textarea
                ref={bodyRef}
                id={ids.body}
                data-field="body"
                value={values.body}
                onChange={(event) => setField("body", event.target.value)}
                onScroll={(event) => {
                  // The editor grows instead of scrolling, but keep the
                  // highlights in line if it ever does scroll.
                  if (highlightsRef.current) {
                    highlightsRef.current.scrollTop =
                      event.currentTarget.scrollTop;
                  }
                }}
                placeholder={
                  "You are writing a follow-up email.\n\nRecipient: {{name}}\nTopic: {{topic}}"
                }
                required
                className="col-start-1 row-start-1 min-h-72 font-mono text-sm leading-relaxed md:text-sm"
                aria-invalid={!!error("body")}
                aria-describedby={describedBy(errorId("body"), ids.bodyCount)}
              />
            </div>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <FieldError id={errorId("body")}>{error("body")}</FieldError>
              <FieldDescription
                id={ids.bodyCount}
                className={cn("ml-auto tabular-nums", {
                  "text-destructive": overLimit,
                })}
              >
                {bodyLength.toLocaleString("en-US")}
                {overLimit
                  ? ` / ${PROMPT_LIMITS.body.toLocaleString("en-US")}`
                  : ""}{" "}
                {bodyLength === 1 ? "character" : "characters"} · ~
                {estimateTokens(values.body).toLocaleString("en-US")} tokens
                {variableCount > 0
                  ? ` · ${pluralize(variableCount, "variable")}`
                  : ""}
              </FieldDescription>
            </div>
          </Field>

          <Field data-invalid={!!error("description")}>
            <FieldLabel htmlFor={ids.description}>
              Description{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </FieldLabel>
            <Textarea
              id={ids.description}
              data-field="description"
              value={values.description}
              onChange={(event) => setField("description", event.target.value)}
              placeholder="When to use this prompt and what it's for"
              className="min-h-16"
              aria-invalid={!!error("description")}
              aria-describedby={errorId("description")}
            />
            <FieldError id={errorId("description")}>
              {error("description")}
            </FieldError>
          </Field>

          <Field data-invalid={!!error("note")}>
            <FieldLabel htmlFor={ids.note}>
              What changed?{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </FieldLabel>
            <Input
              id={ids.note}
              data-field="note"
              value={values.note}
              onChange={(event) => setField("note", event.target.value)}
              placeholder={isEdit ? "Made the tone friendlier" : "First draft"}
              disabled={!newVersion}
              autoComplete="off"
              aria-invalid={!!error("note")}
              aria-describedby={describedBy(
                errorId("note"),
                `${ids.note}-description`,
              )}
            />
            <FieldDescription id={`${ids.note}-description`}>
              {newVersion
                ? "Saved with this version in the prompt's history."
                : "Change the title or prompt to save a new version with a note."}
            </FieldDescription>
            <FieldError id={errorId("note")}>{error("note")}</FieldError>
          </Field>
        </div>

        <div className="flex flex-col gap-5">
          <Field data-invalid={!!error("folderId")}>
            <FieldLabel htmlFor={ids.folder}>Folder</FieldLabel>
            <NativeSelect
              id={ids.folder}
              data-field="folderId"
              value={values.folderId}
              onChange={(event) => setField("folderId", event.target.value)}
              className="w-full"
              aria-invalid={!!error("folderId")}
              aria-describedby={errorId("folderId")}
            >
              <NativeSelectOption value="">No folder</NativeSelectOption>
              {options.folders.map((folder) => (
                <NativeSelectOption key={folder.id} value={folder.id}>
                  {folder.path}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError id={errorId("folderId")}>
              {error("folderId")}
            </FieldError>
          </Field>

          <Field data-invalid={!!error("categoryId")}>
            <FieldLabel htmlFor={ids.category}>Category</FieldLabel>
            <NativeSelect
              id={ids.category}
              data-field="categoryId"
              value={values.categoryId}
              onChange={(event) => setField("categoryId", event.target.value)}
              className="w-full"
              aria-invalid={!!error("categoryId")}
              aria-describedby={errorId("categoryId")}
            >
              <NativeSelectOption value="">No category</NativeSelectOption>
              {options.categories.map((category) => (
                <NativeSelectOption key={category.id} value={category.id}>
                  {category.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError id={errorId("categoryId")}>
              {error("categoryId")}
            </FieldError>
          </Field>

          <Field data-invalid={!!error("tagIds")}>
            <FieldLabel htmlFor={ids.tags}>Tags</FieldLabel>
            <TagInput
              id={ids.tags}
              tags={options.tags}
              selectedIds={values.tagIds}
              newTags={values.newTags}
              max={PROMPT_LIMITS.tags}
              invalid={!!error("tagIds")}
              describedBy={errorId("tagIds")}
              onChange={({ tagIds, newTags }) => {
                setField("tagIds", tagIds);
                setField("newTags", newTags);
              }}
            />
            <FieldError id={errorId("tagIds")}>{error("tagIds")}</FieldError>
          </Field>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-auto -mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {saved
              ? "Saved"
              : isEdit && !canSave
                ? "No changes yet"
                : unsaved
                  ? "Unsaved changes"
                  : ""}
          </p>
        )}
        <div className="ml-auto flex gap-2">
          <Link
            href={cancelHref}
            className={buttonVariants({ variant: "outline" })}
          >
            Cancel
          </Link>
          <SaveButton
            label={
              suggestion
                ? "Accept and save"
                : isEdit
                  ? "Save changes"
                  : "Create prompt"
            }
            pending={isPending || saved}
            disabled={!canSave}
          />
        </div>
      </div>
    </form>
  );
}

function SaveButton({
  label,
  pending,
  disabled,
}: {
  label: string;
  pending: boolean;
  disabled: boolean;
}) {
  const shortcut = useShortcutLabel("S");
  return (
    <Button
      type="submit"
      disabled={disabled || pending}
      title={shortcut ? `${label} (${shortcut})` : undefined}
    >
      {pending ? "Saving…" : label}
      {shortcut && !pending ? (
        <kbd className="ml-1 hidden font-sans text-xs opacity-70 sm:inline">
          {shortcut}
        </kbd>
      ) : null}
    </Button>
  );
}
