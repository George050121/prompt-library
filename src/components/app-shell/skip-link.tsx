"use client";

/**
 * The first thing Tab reaches on every page: a link past the sidebar and top
 * bar to the page itself, hidden until it has focus. Without it a keyboard
 * user tabs through every folder, category and tag first.
 */
export function SkipLink({ targetId }: { targetId: string }) {
  return (
    <a
      href={`#${targetId}`}
      onClick={(event) => {
        const content = document.getElementById(targetId);
        if (!content) return;
        // Focus the content rather than follow the link, so the address
        // doesn't change.
        event.preventDefault();
        content.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-md focus:ring-3 focus:ring-ring/50 focus:outline-none"
    >
      Skip to content
    </a>
  );
}
