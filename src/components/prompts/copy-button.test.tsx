import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { recordPromptCopyAction } from "@/lib/prompts/actions";
import { axeViolations } from "@/test/axe";

import { CopyButton } from "./copy-button";

vi.mock("@/lib/prompts/actions", () => ({
  recordPromptCopyAction: vi.fn(),
}));

const recordCopyAction = vi.mocked(recordPromptCopyAction);

const plain = {
  id: "p1",
  title: "Follow-up email",
  body: "Write a short follow-up email.",
};

const template = {
  id: "p2",
  title: "Meeting recap",
  body: "Write to {{name}} in a {{tone:friendly}} tone.\nThanks, {{name}}. {{sign-off}}",
};

let writeText: ReturnType<typeof vi.fn>;

function renderButton(
  prompt: { id: string; title: string; body: string },
  iconOnly = false,
) {
  const user = userEvent.setup();
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(
    <>
      <CopyButton prompt={prompt} iconOnly={iconOnly} />
      <Toaster />
    </>,
  );
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  recordCopyAction.mockResolvedValue({ ok: true, data: null });
  writeText = vi.fn().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CopyButton without variables", () => {
  it("copies the text, confirms it in a toast and counts the copy", async () => {
    const user = renderButton(plain);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith(plain.body);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(
      await screen.findByText("Copied “Follow-up email”"),
    ).toBeInTheDocument();
    expect(recordCopyAction).toHaveBeenCalledWith("p1");
  });

  it("still shows the copy as done when counting it fails", async () => {
    recordCopyAction.mockRejectedValue(new Error("Failed to fetch"));
    const user = renderButton(plain);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(
      await screen.findByText("Copied “Follow-up email”"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't/)).not.toBeInTheDocument();
  });

  it("says so when the browser blocks the clipboard, and doesn't count it", async () => {
    writeText.mockRejectedValue(new Error("Not allowed"));
    const user = renderButton(plain);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(
      screen.getByRole("button", { name: "Couldn't copy" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Couldn't copy. Your browser blocked access to the clipboard.",
      ),
    ).toBeInTheDocument();
    expect(recordCopyAction).not.toHaveBeenCalled();
  });

  it("names the prompt on the icon-only button", () => {
    renderButton(plain, true);
    expect(
      screen.getByRole("button", { name: "Copy “Follow-up email”" }),
    ).not.toHaveAttribute("aria-haspopup");
  });
});

describe("CopyButton with variables", () => {
  async function openForm(iconOnly = false) {
    const user = renderButton(template, iconOnly);
    const button = iconOnly
      ? screen.getByRole("button", { name: "Copy “Meeting recap”" })
      : screen.getByRole("button", { name: "Copy…" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(button);
    const dialog = await screen.findByRole("dialog", {
      name: "Fill in and copy",
    });
    return { user, dialog };
  }

  it("opens a form with no accessibility problems", async () => {
    const { dialog } = await openForm();
    expect(await axeViolations(dialog)).toEqual([]);
    // The preview can scroll, so keyboard users can focus it to scroll.
    expect(
      within(dialog).getByRole("region", { name: "Preview" }),
    ).toHaveAttribute("tabindex", "0");
  });

  it("asks for each variable once, showing defaults", async () => {
    const { dialog } = await openForm();

    expect(writeText).not.toHaveBeenCalled();
    const fields = within(dialog).getAllByRole<HTMLTextAreaElement>("textbox");
    expect(fields.map((field) => field.labels?.[0]?.textContent)).toEqual([
      "name",
      "tone",
      "sign-off",
    ]);
    expect(within(dialog).getByLabelText("tone")).toHaveAttribute(
      "placeholder",
      "friendly",
    );
    expect(within(dialog).getByLabelText("tone")).toHaveAccessibleDescription(
      "Leave empty to use “friendly”.",
    );
    expect(within(dialog).getByLabelText("name")).toHaveFocus();
  });

  it("copies the filled-in text, previewing it first", async () => {
    const { user, dialog } = await openForm();

    await user.type(within(dialog).getByLabelText("name"), "Ada");
    await user.type(within(dialog).getByLabelText("sign-off"), "Best, G");

    expect(
      within(dialog).getByText("Everything's filled in"),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: /Copy filled-in prompt/ }),
    );

    expect(writeText).toHaveBeenCalledWith(
      "Write to Ada in a friendly tone.\nThanks, Ada. Best, G",
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByText("Copied “Meeting recap”"),
    ).toBeInTheDocument();
    expect(recordCopyAction).toHaveBeenCalledWith("p2");
  });

  it("leaves empty variables without a default as they are", async () => {
    const { user, dialog } = await openForm();

    expect(within(dialog).getByText("2 left as variables")).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: /Copy filled-in prompt/ }),
    );

    expect(writeText).toHaveBeenCalledWith(
      "Write to {{name}} in a friendly tone.\nThanks, {{name}}. {{sign-off}}",
    );
  });

  it("copies with Cmd+Enter, while Enter adds a line", async () => {
    const { user, dialog } = await openForm(true);

    const name = within(dialog).getByLabelText("name");
    await user.type(name, "Ada{Enter}Lovelace");
    expect(writeText).not.toHaveBeenCalled();
    await user.keyboard("{Meta>}{Enter}{/Meta}");

    expect(writeText).toHaveBeenCalledWith(
      "Write to Ada\nLovelace in a friendly tone.\nThanks, Ada\nLovelace. {{sign-off}}",
    );
  });

  it("can copy the prompt with its variables as written", async () => {
    const { user, dialog } = await openForm();

    await user.type(within(dialog).getByLabelText("name"), "Ada");
    await user.click(
      within(dialog).getByRole("button", { name: "Copy with variables" }),
    );

    expect(writeText).toHaveBeenCalledWith(template.body);
  });

  it("remembers the values for the next copy", async () => {
    const { user, dialog } = await openForm();
    await user.type(within(dialog).getByLabelText("name"), "Ada");
    await user.click(
      within(dialog).getByRole("button", { name: /Copy filled-in prompt/ }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /^Cop/ }));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).getByLabelText("name")).toHaveValue("Ada");
  });

  it("stays open when the browser blocks the clipboard", async () => {
    writeText.mockRejectedValue(new Error("Not allowed"));
    const { user, dialog } = await openForm();

    await user.click(
      within(dialog).getByRole("button", { name: /Copy filled-in prompt/ }),
    );

    expect(
      await screen.findByText(
        "Couldn't copy. Your browser blocked access to the clipboard.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(recordCopyAction).not.toHaveBeenCalled();
  });
});
