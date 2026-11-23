import { redirect } from "next/navigation";

import { pluralize } from "@/lib/format";
import { type LibraryParams, libraryHref } from "@/lib/library-params";
import { listMyPrompts } from "@/lib/prompts/queries";

import { Pagination, ViewToggle } from "./library-controls";
import { PromptCard } from "./prompt-card";
import { PromptList } from "./prompt-list";

const PAGE_SIZE = 24;

/**
 * A page of the signed-in user's prompts as a grid or list, with paging: the
 * whole library, or one folder's prompts. Reads the session, so it must sit
 * inside <Suspense>.
 */
export async function PromptLibrary({
  params,
  folderId,
  path = "/",
  empty,
}: {
  params: LibraryParams;
  /** Only this folder's prompts. Leave out for the whole library. */
  folderId?: string;
  /** The page's path, for the view and paging links. */
  path?: string;
  /** What to show when there are no prompts. */
  empty: React.ReactNode;
}) {
  const result = await listMyPrompts({
    page: params.page,
    pageSize: PAGE_SIZE,
    ...(folderId !== undefined && { folderId }),
  });
  const now = new Date();

  if (result.total === 0) return empty;

  // A page past the end (for example after deleting prompts): go to the last page.
  const lastPage = Math.ceil(result.total / PAGE_SIZE);
  if (params.page > lastPage) {
    redirect(libraryHref({ ...params, page: lastPage }, path));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {pluralize(result.total, "prompt")}
        </p>
        <ViewToggle params={params} path={path} />
      </div>

      {params.view === "grid" ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {result.items.map((prompt) => (
            <li key={prompt.id}>
              <PromptCard prompt={prompt} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <PromptList prompts={result.items} now={now} />
      )}

      <Pagination
        params={params}
        total={result.total}
        pageSize={PAGE_SIZE}
        path={path}
      />
    </div>
  );
}
