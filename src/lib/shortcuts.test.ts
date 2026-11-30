import { afterEach, describe, expect, it } from "vitest";

import {
  isKey,
  isModKey,
  isPlainKeyPress,
  isTypingTarget,
  SHORTCUT_GROUPS,
} from "./shortcuts";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A key press on `target`, as the browser would send it. */
function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
  let pressed: KeyboardEvent | undefined;
  target.addEventListener(
    "keydown",
    (event) => {
      pressed = event as KeyboardEvent;
    },
    { once: true },
  );
  target.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
  );
  return pressed!;
}

function element(html: string): Element {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
}

describe("isTypingTarget", () => {
  it("is true for fields that take text", () => {
    expect(isTypingTarget(element("<input />"))).toBe(true);
    expect(isTypingTarget(element('<input type="search" />'))).toBe(true);
    expect(isTypingTarget(element("<textarea></textarea>"))).toBe(true);
    expect(isTypingTarget(element("<select></select>"))).toBe(true);
    expect(
      isTypingTarget(element('<div contenteditable="true"><b>x</b></div>')),
    ).toBe(true);
  });

  it("is false for buttons, checkboxes and the page", () => {
    expect(isTypingTarget(element("<button>Go</button>"))).toBe(false);
    expect(isTypingTarget(element('<input type="checkbox" />'))).toBe(false);
    expect(isTypingTarget(element('<input type="radio" />'))).toBe(false);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("isPlainKeyPress", () => {
  it("is true for a key on its own, outside fields", () => {
    expect(isPlainKeyPress(press(document.body, { key: "n" }))).toBe(true);
  });

  it("is false with ⌘, Ctrl or Alt, or when repeating", () => {
    expect(
      isPlainKeyPress(press(document.body, { key: "n", metaKey: true })),
    ).toBe(false);
    expect(
      isPlainKeyPress(press(document.body, { key: "n", ctrlKey: true })),
    ).toBe(false);
    expect(
      isPlainKeyPress(press(document.body, { key: "n", altKey: true })),
    ).toBe(false);
    expect(
      isPlainKeyPress(press(document.body, { key: "n", repeat: true })),
    ).toBe(false);
  });

  it("is false while typing in a field", () => {
    expect(isPlainKeyPress(press(element("<input />"), { key: "n" }))).toBe(
      false,
    );
  });

  it("is false while a dialog or menu is open", () => {
    const button = element(
      '<div role="dialog"><button>OK</button></div>',
    ).firstElementChild!;
    expect(isPlainKeyPress(press(button, { key: "n" }))).toBe(false);
    element('<div role="menu"></div><button>Other</button>');
    expect(
      isPlainKeyPress(press(document.querySelector("button")!, { key: "n" })),
    ).toBe(false);
  });

  it("ignores a dialog that's closing", () => {
    element('<div role="dialog" data-closed></div>');
    expect(isPlainKeyPress(press(document.body, { key: "n" }))).toBe(true);
  });

  it("is false once something else has handled it", () => {
    const target = element("<button>Go</button>");
    target.addEventListener("keydown", (event) => event.preventDefault());
    expect(isPlainKeyPress(press(target, { key: "n" }))).toBe(false);
  });
});

describe("isKey", () => {
  it("matches letters without Shift, in either case", () => {
    expect(isKey(press(document.body, { key: "n" }), "n")).toBe(true);
    expect(isKey(press(document.body, { key: "N" }), "n")).toBe(true);
    expect(isKey(press(document.body, { key: "N", shiftKey: true }), "n")).toBe(
      false,
    );
    expect(isKey(press(document.body, { key: "m" }), "n")).toBe(false);
  });

  it("matches symbols however they're typed", () => {
    expect(isKey(press(document.body, { key: "?", shiftKey: true }), "?")).toBe(
      true,
    );
    expect(isKey(press(document.body, { key: "/" }), "/")).toBe(true);
  });
});

describe("isModKey", () => {
  it("matches ⌘ or Ctrl with the key, and nothing else", () => {
    expect(
      isModKey(press(document.body, { key: "k", metaKey: true }), "k"),
    ).toBe(true);
    expect(
      isModKey(press(document.body, { key: "K", ctrlKey: true }), "k"),
    ).toBe(true);
    expect(isModKey(press(document.body, { key: "k" }), "k")).toBe(false);
    expect(
      isModKey(
        press(document.body, { key: "k", metaKey: true, shiftKey: true }),
        "k",
      ),
    ).toBe(false);
  });
});

describe("SHORTCUT_GROUPS", () => {
  it("lists each shortcut once in its group", () => {
    for (const group of SHORTCUT_GROUPS) {
      const descriptions = group.shortcuts.map((s) => s.description);
      expect(new Set(descriptions).size).toBe(descriptions.length);
    }
  });
});
