"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { newPromptPath, workspaceIdFrom } from "@/lib/library/paths";

/** The top bar's "New prompt" button, starting a prompt in `href`'s library. */
export function NewPromptLink({ href = "/prompts/new" }: { href?: string }) {
  return (
    <Link
      href={href}
      aria-label="New prompt"
      aria-keyshortcuts="N"
      className={buttonVariants()}
    >
      <Plus data-icon="inline-start" aria-hidden />
      <span className="hidden sm:inline">New prompt</span>
    </Link>
  );
}

/**
 * "New prompt" for the page open: on a workspace's pages, a prompt in the
 * workspace. Reads the URL, so it must sit inside <Suspense>, with a plain
 * NewPromptLink as the fallback.
 */
export function CurrentNewPromptLink() {
  return <NewPromptLink href={newPromptPath(workspaceIdFrom(usePathname()))} />;
}
