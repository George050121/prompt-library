// What to say before something moves to another library, so nobody shares a
// prompt with a team, or takes one away from it, without knowing. Plain
// functions, shared by Move to… and drag and drop.

import { joinNames } from "@/lib/format";

import { type LibraryChoice, OWN_LIBRARY_NAME } from "./types";

/** A question to confirm a move with. */
export type ShareNotice = {
  title: string;
  description: string;
  /** The confirm button's label. */
  action: string;
};

/** "you, Ada and Grace", or "you, Ada, Grace and 2 others". */
export function audience(library: LibraryChoice): string {
  const named = ["you", ...library.otherMembers];
  const others = library.memberCount - named.length;
  if (others <= 0) return joinNames(named);
  return `${named.join(", ")} and ${others} ${others === 1 ? "other" : "others"}`;
}

/**
 * The question to ask before moving things from the libraries `from` (their
 * workspace IDs, null for the user's own) to `to`, or null if they're all in
 * `to` already. `what` is how the question refers to them, such as "it",
 * "them" or "the folder and everything in it".
 */
export function shareNotice(
  to: LibraryChoice,
  from: (string | null)[],
  libraries: LibraryChoice[],
  what: string,
): ShareNotice | null {
  const leaving = [...new Set(from)].filter((id) => id !== to.workspaceId);
  if (leaving.length === 0) return null;
  const left = leaving
    .filter((id): id is string => id !== null)
    .map(
      (id) =>
        libraries.find((library) => library.workspaceId === id)?.name ??
        "the workspace",
    );

  if (to.workspaceId === null) {
    return {
      title: `Move to ${OWN_LIBRARY_NAME.toLowerCase()}?`,
      description: `Only you will see ${what}. ${leaves(what)} ${joinNames(left)}, so the other people there won’t see ${what === "them" ? "them" : "it"} any more.`,
      action: `Move to ${OWN_LIBRARY_NAME.toLowerCase()}`,
    };
  }

  const who =
    to.memberCount === 1
      ? `You’re the only one in ${to.name} so far: everyone you invite will be able to see, change and use ${what}.`
      : `Everyone in ${to.name} will be able to see, change and use ${what}: ${audience(to)}.`;
  const lost =
    left.length > 0
      ? ` People in ${joinNames(left)} who aren’t in ${to.name} won’t see ${what === "them" ? "them" : "it"} any more.`
      : "";
  const sharing = left.length === 0;
  return {
    title: sharing ? `Share with ${to.name}?` : `Move to ${to.name}?`,
    description: who + lost,
    action: sharing ? `Share with ${to.name}` : `Move to ${to.name}`,
  };
}

/** "It leaves", "They leave" or "The folder and everything in it leaves". */
function leaves(what: string): string {
  if (what === "them") return "They leave";
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} leaves`;
}
