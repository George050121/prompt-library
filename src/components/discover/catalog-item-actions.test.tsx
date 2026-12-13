import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addCatalogItemToMyLibraryAction } from "@/lib/catalog/actions";
import { downloadExport } from "@/lib/import-export/download";

import { CatalogItemActions } from "./catalog-item-actions";

vi.mock("@/lib/catalog/actions", () => ({
  addCatalogItemToMyLibraryAction: vi.fn(),
}));
vi.mock("@/lib/import-export/download", () => ({ downloadExport: vi.fn() }));

const push = vi.fn();
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push }),
}));

const add = vi.mocked(addCatalogItemToMyLibraryAction);
const download = vi.mocked(downloadExport);

const item = { id: "c1", name: "grill-me", skillName: "grill-me" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(toast, "success");
  vi.spyOn(toast, "error");
  vi.spyOn(toast, "loading").mockReturnValue("export-toast");
});

describe("CatalogItemActions", () => {
  it("adds the item to the library and opens the copy", async () => {
    add.mockResolvedValue({ ok: true, data: { id: "p9" } });
    const user = userEvent.setup();
    render(<CatalogItemActions item={item} />);

    await user.click(screen.getByRole("button", { name: "Add to my library" }));

    expect(add).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/p9"));
    expect(toast.success).toHaveBeenCalledWith(
      "Added “grill-me” to your library",
    );
  });

  it.each([
    ["not_found", "This skill is no longer on Discover."],
    [
      "link_only",
      "This skill’s license doesn’t let Prompt Library copy it. Get it from its source.",
    ],
    [
      "too_long",
      "This skill is too long to be a prompt. Export it as a Claude Code skill instead.",
    ],
  ] as const)("says why it couldn't add it: %s", async (error, message) => {
    add.mockResolvedValue({ ok: false, error });
    const user = userEvent.setup();
    render(<CatalogItemActions item={item} />);

    await user.click(screen.getByRole("button", { name: "Add to my library" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
  });

  it("says so when it can't reach the server", async () => {
    add.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    render(<CatalogItemActions item={item} />);

    await user.click(screen.getByRole("button", { name: "Add to my library" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t add it to your library. Check your connection and try again.",
    );
  });

  it("exports the skill and says how to use it", async () => {
    download.mockResolvedValue({
      ok: true,
      fileName: "prompt-library-claude-code-grill-me-2026-12-13.zip",
    });
    const user = userEvent.setup();
    render(<CatalogItemActions item={item} />);

    const link = screen.getByRole("link", {
      name: "Export as Claude Code skill",
    });
    expect(link).toHaveAttribute("href", "/api/discover/c1/skill");
    await user.click(link);

    expect(download).toHaveBeenCalledWith(
      "/api/discover/c1/skill",
      "grill-me.zip",
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Downloaded prompt-library-claude-code-grill-me-2026-12-13.zip",
        {
          id: "export-toast",
          description:
            "Unzip it at the top of a repository. In Claude Code there, type /grill-me to run it.",
          duration: 10_000,
        },
      ),
    );
  });
});
