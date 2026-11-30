import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createPromptAction, updatePromptAction } from "@/lib/prompts/actions";
import type {
  PromptFormOptions,
  PromptFormValues,
} from "@/lib/prompts/form-values";

import { PromptForm } from "./prompt-form";

vi.mock("@/lib/prompts/actions", () => ({
  createPromptAction: vi.fn(),
  updatePromptAction: vi.fn(),
}));
vi.mock("@/lib/optimizations/actions", () => ({
  optimizePromptAction: vi.fn(),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const createAction = vi.mocked(createPromptAction);
const updateAction = vi.mocked(updatePromptAction);

const options: PromptFormOptions = {
  folders: [
    { id: "work", path: "Work" },
    { id: "emails", path: "Work / Emails" },
  ],
  categories: [{ id: "writing", name: "Writing", color: "blue" }],
  tags: [
    { id: "email", name: "email" },
    { id: "tone", name: "tone" },
  ],
};

const saved: PromptFormValues = {
  title: "Follow-up email",
  body: "Write a follow-up email to {{name}}.",
  description: "",
  folderId: "emails",
  categoryId: "writing",
  tagIds: ["email"],
  newTags: [],
  note: "",
};

// What the actions return on success. The form only reads the ID and title.
const ok = (id: string, title = saved.title) =>
  ({ ok: true, data: { id, title } }) as Awaited<
    ReturnType<typeof createPromptAction>
  >;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(toast, "success");
});

function renderCreate() {
  return render(<PromptForm options={options} cancelHref="/" />);
}

function renderEdit({ aiReady = false } = {}) {
  return render(
    <PromptForm
      promptId="p1"
      initialValues={saved}
      options={options}
      cancelHref="/prompts/p1"
      aiReady={aiReady}
    />,
  );
}

describe("creating a prompt", () => {
  it("labels every field", () => {
    renderCreate();
    // There's nothing saved to optimize yet.
    expect(
      screen.queryByRole("button", { name: "Optimize" }),
    ).not.toBeInTheDocument();
    for (const name of ["Title", "Prompt", "Description (optional)"]) {
      expect(screen.getByRole("textbox", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("combobox", { name: "Folder" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Tags" })).toBeInTheDocument();
  });

  it("shows what's missing instead of saving", async () => {
    const user = userEvent.setup();
    renderCreate();

    await user.click(screen.getByRole("button", { name: /Create prompt/ }));

    expect(screen.getByText("Give the prompt a title.")).toBeInTheDocument();
    expect(screen.getByText("The prompt can't be empty.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(createAction).not.toHaveBeenCalled();
  });

  it("saves every field and opens the new prompt", async () => {
    const user = userEvent.setup();
    createAction.mockResolvedValue(ok("new-id", "Hello"));
    renderCreate();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "Hello");
    await user.type(
      screen.getByRole("textbox", { name: "Prompt" }),
      "Say hello to {{{{name}}",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Folder" }),
      "Work / Emails",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Category" }),
      "Writing",
    );
    // An existing tag from the suggestions, and a new one typed in.
    await user.type(screen.getByRole("combobox", { name: "Tags" }), "to");
    await user.keyboard("{Enter}");
    await user.type(
      screen.getByRole("combobox", { name: "Tags" }),
      "Follow Up{Enter}",
    );
    await user.type(
      screen.getByRole("textbox", { name: "What changed? (optional)" }),
      "First draft",
    );
    await user.click(screen.getByRole("button", { name: /Create prompt/ }));

    expect(createAction).toHaveBeenCalledWith({
      title: "Hello",
      body: "Say hello to {{name}}",
      description: "",
      folderId: "emails",
      categoryId: "writing",
      tagIds: ["tone"],
      newTags: ["follow-up"],
      note: "First draft",
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/new-id"));
    expect(toast.success).toHaveBeenCalledWith("Created “Hello”");
  });

  it("starts in the folder it was created from", async () => {
    const user = userEvent.setup();
    createAction.mockResolvedValue(ok("new-id", "Hello"));
    render(
      <PromptForm
        options={options}
        cancelHref="/folders/emails"
        defaultFolderId="emails"
      />,
    );

    expect(screen.getByRole("combobox", { name: "Folder" })).toHaveValue(
      "emails",
    );
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      "/folders/emails",
    );
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Hello");
    await user.type(screen.getByRole("textbox", { name: "Prompt" }), "Hi");
    await user.click(screen.getByRole("button", { name: /Create prompt/ }));

    expect(createAction).toHaveBeenCalledWith(
      expect.objectContaining({ folderId: "emails" }),
    );
  });

  it("shows errors the server sends back next to their field", async () => {
    const user = userEvent.setup();
    createAction.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: { folderId: ["That folder doesn't exist."] },
    });
    renderCreate();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "Hello");
    await user.type(screen.getByRole("textbox", { name: "Prompt" }), "Hi");
    await user.click(screen.getByRole("button", { name: /Create prompt/ }));

    expect(
      await screen.findByText("That folder doesn't exist."),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("says so when saving fails", async () => {
    const user = userEvent.setup();
    createAction.mockRejectedValue(new Error("Failed to fetch"));
    renderCreate();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "Hello");
    await user.type(screen.getByRole("textbox", { name: "Prompt" }), "Hi");
    await user.click(screen.getByRole("button", { name: /Create prompt/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save the prompt.",
    );
  });

  it("counts characters and estimates tokens as you type", async () => {
    const user = userEvent.setup();
    renderCreate();

    expect(screen.getByText("0 characters · ~0 tokens")).toBeInTheDocument();
    await user.type(
      screen.getByRole("textbox", { name: "Prompt" }),
      "Hello!!!",
    );
    expect(screen.getByText("8 characters · ~2 tokens")).toBeInTheDocument();
  });

  it("counts and highlights the prompt's variables", () => {
    const { container } = renderCreate();
    fireEvent.change(screen.getByRole("textbox", { name: "Prompt" }), {
      target: { value: "Hi {{name}}, {{name}} and {{tone:warm}} {{user.id}}" },
    });

    expect(screen.getByText(/ · 2 variables$/)).toBeInTheDocument();
    expect(
      [...container.querySelectorAll("[aria-hidden] mark")].map(
        (mark) => mark.textContent,
      ),
    ).toEqual(["{{name}}", "{{name}}", "{{tone:warm}}"]);
  });
});

describe("editing a prompt", () => {
  it("starts from the saved values with nothing to save", () => {
    renderEdit();

    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue(
      "Follow-up email",
    );
    expect(screen.getByRole("combobox", { name: "Folder" })).toHaveValue(
      "emails",
    );
    expect(
      screen.getByRole("button", { name: "Remove #email" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save changes/ })).toBeDisabled();
    expect(screen.getByText("No changes yet")).toBeInTheDocument();
  });

  it("only takes a note when the title or text changes", async () => {
    const user = userEvent.setup();
    renderEdit();
    const note = screen.getByRole("textbox", {
      name: "What changed? (optional)",
    });

    await user.type(
      screen.getByRole("combobox", { name: "Tags" }),
      "tone{Enter}",
    );
    expect(note).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "s");
    expect(note).toBeEnabled();
  });

  it("sends only what changed, with the note", async () => {
    const user = userEvent.setup();
    updateAction.mockResolvedValue(ok("p1"));
    renderEdit();

    await user.type(
      screen.getByRole("textbox", { name: "Prompt" }),
      " Be brief.",
    );
    await user.type(
      screen.getByRole("textbox", { name: "What changed? (optional)" }),
      "Shorter",
    );
    await user.click(screen.getByRole("button", { name: /Save changes/ }));

    expect(updateAction).toHaveBeenCalledWith("p1", {
      body: "Write a follow-up email to {{name}}. Be brief.",
      note: "Shorter",
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/p1"));
    expect(toast.success).toHaveBeenCalledWith("Saved “Follow-up email”");
  });

  it("saves with Cmd+S or Ctrl+S", async () => {
    const user = userEvent.setup();
    updateAction.mockResolvedValue(ok("p1"));
    renderEdit();

    await user.type(
      screen.getByRole("combobox", { name: "Tags" }),
      "tone{Enter}",
    );
    const event = new KeyboardEvent("keydown", {
      key: "s",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    await waitFor(() =>
      expect(updateAction).toHaveBeenCalledWith("p1", {
        tagIds: ["email", "tone"],
      }),
    );
  });

  it("ignores Cmd+S when there's nothing to save", () => {
    renderEdit();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(updateAction).not.toHaveBeenCalled();
  });

  it("offers to optimize the saved version, once changes are saved", async () => {
    const user = userEvent.setup();
    renderEdit({ aiReady: true });
    const optimize = screen.getByRole("button", { name: "Optimize" });
    expect(optimize).toBeEnabled();

    await user.type(screen.getByRole("textbox", { name: "Prompt" }), "!");

    expect(optimize).toBeDisabled();
    expect(optimize).toHaveAccessibleDescription(
      "Save your changes to optimize",
    );
  });

  it("starts from Claude's suggestion, and saving accepts it", async () => {
    const user = userEvent.setup();
    updateAction.mockResolvedValue(ok("p1"));
    render(
      <PromptForm
        promptId="p1"
        initialValues={saved}
        suggestion={{
          id: "r1",
          body: "Write a short follow-up email to {{name}}.",
          summary: "Made it shorter.",
        }}
        options={options}
        cancelHref="/prompts/p1"
      />,
    );
    const body = screen.getByRole("textbox", { name: "Prompt" });

    expect(body).toHaveValue("Write a short follow-up email to {{name}}.");
    expect(
      screen.getByRole("textbox", { name: "What changed? (optional)" }),
    ).toHaveValue("Made it shorter.");
    expect(
      screen.getByRole("link", { name: "Back to the suggestion" }),
    ).toHaveAttribute("href", "/prompts/p1/optimizations/r1");

    await user.type(body, " Be warm.");
    await user.click(screen.getByRole("button", { name: /Accept and save/ }));

    expect(updateAction).toHaveBeenCalledWith("p1", {
      body: "Write a short follow-up email to {{name}}. Be warm.",
      note: "Made it shorter.",
      optimizationId: "r1",
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/p1"));
  });

  it("says when the AI features aren't set up", () => {
    renderEdit();
    const optimize = screen.getByRole("button", { name: "Optimize" });
    expect(optimize).toBeDisabled();
    expect(optimize).toHaveAccessibleDescription("AI features aren't set up");
  });
});

describe("leaving with unsaved changes", () => {
  // A link elsewhere on the page, like one in the sidebar. `reached` records
  // whether a click got through to it; it also stops jsdom trying to navigate.
  function renderWithLink() {
    renderEdit();
    render(<a href="/favorites">Favorites</a>);
    const link = screen.getByRole("link", { name: "Favorites" });
    const reached = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", reached);
    return { link, reached };
  }

  function unloadIsBlocked() {
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    return unload.defaultPrevented;
  }

  it("lets you leave freely when nothing changed", () => {
    const confirm = vi.spyOn(window, "confirm");
    const { link, reached } = renderWithLink();

    fireEvent.click(link);

    expect(confirm).not.toHaveBeenCalled();
    expect(reached).toHaveBeenCalled();
    expect(unloadIsBlocked()).toBe(false);
  });

  it("asks first, and stays if you say no", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { link, reached } = renderWithLink();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "!");
    fireEvent.click(link);

    expect(confirm).toHaveBeenCalledWith(
      "Leave without saving? Your changes will be lost.",
    );
    expect(reached).not.toHaveBeenCalled();
    expect(unloadIsBlocked()).toBe(true);
  });

  it("lets you go if you confirm", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { link, reached } = renderWithLink();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "!");
    fireEvent.click(link);

    expect(confirm).toHaveBeenCalled();
    expect(reached).toHaveBeenCalled();
  });

  it("doesn't ask for links that open in a new tab", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    const { link, reached } = renderWithLink();

    await user.type(screen.getByRole("textbox", { name: "Title" }), "!");
    fireEvent.click(link, { metaKey: true });

    expect(confirm).not.toHaveBeenCalled();
    expect(reached).toHaveBeenCalled();
  });
});
