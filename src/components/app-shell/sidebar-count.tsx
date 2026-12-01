/**
 * The number of prompts at the end of a sidebar row, read out as "3 prompts".
 * Put it right after the row's name, inside the link. It's part of the link's
 * text rather than an aria-label, so the accessible name starts with what's on
 * screen ("Work 3 prompts"), which is what voice control users say to click it.
 *
 * The spaces between the parts are text, so they're in the accessible name in
 * every browser. In the row's flex layout they take no room.
 */
export function SidebarPromptCount({ count }: { count: number }) {
  return (
    <>
      {" "}
      <span className="ml-auto pl-1 text-xs text-sidebar-foreground/60 tabular-nums">
        {count}
      </span>{" "}
      <span className="sr-only">{count === 1 ? "prompt" : "prompts"}</span>
    </>
  );
}
