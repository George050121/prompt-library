import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { downloadExport } from "@/lib/import-export/download";

import { ExportLink } from "./export-link";

vi.mock("@/lib/import-export/download", () => ({ downloadExport: vi.fn() }));
const download = vi.mocked(downloadExport);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(toast, "loading").mockReturnValue("export-toast");
  vi.spyOn(toast, "success");
  vi.spyOn(toast, "error");
});

describe("ExportLink", () => {
  it("is a link to the file, for before the page's code loads", () => {
    render(
      <ExportLink type="markdown" folderId="f1">
        Markdown
      </ExportLink>,
    );

    expect(screen.getByRole("link", { name: "Markdown" })).toHaveAttribute(
      "href",
      "/api/export?type=markdown&folder=f1",
    );
  });

  it("downloads the file and says so", async () => {
    download.mockResolvedValue({
      ok: true,
      fileName: "prompt-library-2026-11-30.json",
    });
    render(<ExportLink type="json">JSON file</ExportLink>);

    fireEvent.click(screen.getByRole("link", { name: "JSON file" }));

    expect(download).toHaveBeenCalledWith(
      "/api/export?type=json",
      "prompt-library.json",
    );
    expect(toast.loading).toHaveBeenCalledWith("Preparing your export…");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Downloaded prompt-library-2026-11-30.json",
        { id: "export-toast" },
      ),
    );
  });

  it("says why when the export fails", async () => {
    download.mockResolvedValue({
      ok: false,
      message: "This folder no longer exists. It may have been deleted.",
    });
    render(
      <ExportLink type="json" folderId="gone">
        JSON file
      </ExportLink>,
    );

    fireEvent.click(screen.getByRole("link", { name: "JSON file" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "This folder no longer exists. It may have been deleted.",
        { id: "export-toast" },
      ),
    );
  });

  it("leaves a click with a modifier key to the browser", () => {
    render(<ExportLink type="json">JSON file</ExportLink>);

    fireEvent.click(screen.getByRole("link", { name: "JSON file" }), {
      metaKey: true,
    });

    expect(download).not.toHaveBeenCalled();
  });
});
