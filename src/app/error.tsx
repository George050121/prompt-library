"use client";

import { PageError } from "@/components/errors/page-error";

// Shown when the app shell itself, or the sign-in page, fails to load. Errors
// in a page are caught nearer, by (app)/error.tsx, which keeps the shell.
export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
      <div className="flex w-full max-w-lg flex-col">
        <PageError error={error} retry={retry} />
      </div>
    </main>
  );
}
