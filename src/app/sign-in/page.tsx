import { BookOpen, LogIn } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/session";

import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = { title: "Sign in" };

// Only allow redirects to paths on this site, so `?callbackURL=` can't send people elsewhere.
function safeCallbackURL(value: string | string[] | undefined) {
  const url = Array.isArray(value) ? value[0] : value;
  if (
    !url ||
    !url.startsWith("/") ||
    url.startsWith("//") ||
    url.startsWith("/\\")
  ) {
    return "/";
  }
  return url;
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex min-h-svh flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-8 text-center">
        <div className="flex flex-col items-center gap-4">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <BookOpen className="size-6" aria-hidden />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              Sign in to Prompt Library
            </h1>
            <p className="text-sm text-muted-foreground">
              Save, organize and optimize your prompts.
            </p>
          </div>
        </div>

        {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
        <Suspense
          fallback={
            <Button size="lg" className="w-full" disabled>
              <LogIn data-icon="inline-start" aria-hidden />
              Continue with GitHub
            </Button>
          }
        >
          <SignInForm searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function SignInForm({
  searchParams,
}: Pick<PageProps<"/sign-in">, "searchParams">) {
  const params = await searchParams;
  const callbackURL = safeCallbackURL(params.callbackURL);

  // Already signed in: go straight to the app.
  if (await getCurrentUser()) {
    redirect(callbackURL);
  }

  return (
    <div className="space-y-3">
      {params.error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          GitHub sign-in didn&apos;t finish. Please try again.
        </p>
      ) : null}
      <SignInButton callbackURL={callbackURL} />
    </div>
  );
}
