"use client";

import { LogIn } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignInButton({ callbackURL }: { callbackURL: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithGitHub() {
    setPending(true);
    setError(null);
    // Redirects the browser to GitHub. On success GitHub sends the user back to
    // Better Auth's callback, which sets the session cookie and opens `callbackURL`.
    const { error } = await authClient.signIn.social({
      provider: "github",
      callbackURL,
      errorCallbackURL: "/sign-in?error=github",
    });
    if (error) {
      setError(
        error.message || "Couldn't start GitHub sign-in. Please try again.",
      );
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        size="lg"
        className="w-full"
        onClick={signInWithGitHub}
        disabled={pending}
      >
        <LogIn data-icon="inline-start" aria-hidden />
        {pending ? "Redirecting to GitHub…" : "Continue with GitHub"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
