// Keyboard shortcuts: the list the ? dialog shows, and the checks that keep
// single-key shortcuts out of the way while typing.

/** A key to press. "mod" is ⌘ on Apple devices and Ctrl elsewhere. */
export type ShortcutKey = "mod" | (string & {});

export type Shortcut = { keys: ShortcutKey[]; description: string };

export type ShortcutGroup = { title: string; shortcuts: Shortcut[] };

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Anywhere",
    shortcuts: [
      { keys: ["mod", "K"], description: "Open the command palette" },
      { keys: ["/"], description: "Search prompts" },
      { keys: ["N"], description: "New prompt" },
      { keys: ["?"], description: "Show keyboard shortcuts" },
      { keys: ["mod", "B"], description: "Show or hide the sidebar" },
    ],
  },
  {
    title: "On a prompt’s page",
    shortcuts: [
      { keys: ["C"], description: "Copy the prompt" },
      { keys: ["E"], description: "Edit the prompt" },
    ],
  },
  {
    title: "In the command palette",
    shortcuts: [
      { keys: ["↑", "↓"], description: "Move through the results" },
      { keys: ["Enter"], description: "Open the result" },
      { keys: ["mod", "Enter"], description: "Copy the prompt" },
      { keys: ["Esc"], description: "Close" },
    ],
  },
  {
    title: "When editing",
    shortcuts: [
      { keys: ["mod", "S"], description: "Save the prompt" },
      {
        keys: ["mod", "Enter"],
        description: "Copy, when filling in variables",
      },
    ],
  },
];

const TEXT_INPUTS = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
]);

/** Whether keys pressed in this element type text. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLInputElement) return TEXT_INPUTS.has(target.type);
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  return target.closest('[contenteditable]:not([contenteditable="false"])')
    ? true
    : (target as HTMLElement).isContentEditable === true;
}

/** Something that has the keyboard to itself: a dialog, sheet or menu. */
const OPEN_POPUP =
  '[role="dialog"]:not([data-closed]), [role="alertdialog"]:not([data-closed]), [role="menu"]:not([data-closed])';

/** Whether a dialog, sheet or menu is open. */
export function isPopupOpen(): boolean {
  return document.querySelector(OPEN_POPUP) !== null;
}

/**
 * Whether a key press is one for a single-key shortcut such as N: not typed
 * into a field, without ⌘, Ctrl or Alt, and with no dialog or menu open.
 */
export function isPlainKeyPress(event: KeyboardEvent): boolean {
  return (
    !event.defaultPrevented &&
    !event.repeat &&
    !event.isComposing &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !isTypingTarget(event.target) &&
    !isPopupOpen()
  );
}

/**
 * Whether a plain key press is `key`. Letters match without Shift, in either
 * case of Caps Lock; symbols such as "?" match however they're typed.
 */
export function isKey(event: KeyboardEvent, key: string): boolean {
  if (/^[a-z]$/i.test(key)) {
    return !event.shiftKey && event.key.toLowerCase() === key.toLowerCase();
  }
  return event.key === key;
}

/** Whether a key press is ⌘ or Ctrl with `key`, and nothing else. */
export function isModKey(event: KeyboardEvent, key: string): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === key.toLowerCase()
  );
}
