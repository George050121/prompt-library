import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadExport, fileNameFrom } from "./download";

describe("fileNameFrom", () => {
  it("reads the name from a Content-Disposition header", () => {
    expect(
      fileNameFrom(
        'attachment; filename="prompt-library-2026-11-30.json"',
        "fallback.json",
      ),
    ).toBe("prompt-library-2026-11-30.json");
  });

  it("falls back when there's no name", () => {
    expect(fileNameFrom(null, "fallback.zip")).toBe("fallback.zip");
    expect(fileNameFrom("attachment", "fallback.zip")).toBe("fallback.zip");
    expect(fileNameFrom('attachment; filename=""', "fallback.zip")).toBe(
      "fallback.zip",
    );
  });
});

describe("downloadExport", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    clicked = [];
    URL.createObjectURL = vi.fn(() => "blob:export");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("saves the file with the name the server gave", async () => {
    fetchMock.mockResolvedValue(
      new Response('{"prompts":[]}', {
        headers: {
          "content-type": "application/json",
          "content-disposition":
            'attachment; filename="prompt-library-2026-11-30.json"',
        },
      }),
    );

    const result = await downloadExport(
      "/api/export?type=json",
      "prompt-library.json",
    );

    expect(result).toEqual({
      ok: true,
      fileName: "prompt-library-2026-11-30.json",
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/export?type=json", {
      cache: "no-store",
    });
    expect(clicked).toHaveLength(1);
    expect(clicked[0]!.download).toBe("prompt-library-2026-11-30.json");
    expect(clicked[0]!.href).toBe("blob:export");
    // The temporary link is gone again.
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("passes on the server's explanation of a problem", async () => {
    fetchMock.mockResolvedValue(
      new Response("This folder no longer exists. It may have been deleted.", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      }),
    );

    expect(await downloadExport("/api/export?folder=gone", "x.json")).toEqual({
      ok: false,
      message: "This folder no longer exists. It may have been deleted.",
    });
    expect(clicked).toHaveLength(0);
  });

  it("says only that it failed when the server's answer isn't a message", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Internal Server Error</html>", {
        status: 500,
        headers: { "content-type": "text/html" },
      }),
    );

    expect(await downloadExport("/api/export", "x.json")).toEqual({
      ok: false,
      message: "Couldn’t export. Try again.",
    });
  });

  it("says to check the connection when the request fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await downloadExport("/api/export", "x.json")).toEqual({
      ok: false,
      message: "Couldn’t export. Check your connection and try again.",
    });
  });

  it("says to sign in again when the session has ended", async () => {
    const response = new Response("<html>Sign in</html>", {
      headers: { "content-type": "text/html" },
    });
    Object.defineProperties(response, {
      redirected: { value: true },
      url: { value: "http://localhost:3000/sign-in?callbackURL=%2Fsettings" },
    });
    fetchMock.mockResolvedValue(response);

    expect(await downloadExport("/api/export", "x.json")).toEqual({
      ok: false,
      message: "You’ve been signed out. Sign in again, then export.",
    });
    expect(clicked).toHaveLength(0);
  });
});
