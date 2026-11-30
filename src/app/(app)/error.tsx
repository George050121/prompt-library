"use client";

import { PageError } from "@/components/errors/page-error";

// Shown in place of a page that fails to load, inside the app shell, so the
// sidebar and top bar stay and the rest of the library is a click away.
export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col p-4 sm:p-6">
      <PageError error={error} retry={retry} />
    </div>
  );
}
