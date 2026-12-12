// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  APACHE_LICENSE,
  blobSha,
  fakeGitHub,
  type FakeRepo,
  MIT_LICENSE,
  skillFile,
} from "@/test/fake-github";

import {
  BadTokenError,
  GitHubError,
  MAX_FILE_BYTES,
  readSource,
  RepoGoneError,
} from "./github";
import type { CatalogSourceConfig } from "./sources";

const source: CatalogSourceConfig = {
  key: "test-skills",
  repo: "someone/skills",
  folders: ["skills/core", "skills/extra"],
  exclude: ["setup"],
  author: { name: "Someone", url: "https://github.com/someone" },
  tags: [],
  licenses: {},
};

const repo: FakeRepo = {
  repo: "someone/skills",
  stars: 1234,
  license: "MIT",
  committedAt: "2026-12-10T08:00:00Z",
  files: {
    LICENSE: MIT_LICENSE,
    "README.md": "# Skills",
    "skills/core/tdd/SKILL.md": skillFile("tdd", "Test first."),
    "skills/core/review/SKILL.md": skillFile("review", "Review code."),
    "skills/core/review/LICENSE.txt": APACHE_LICENSE,
    // Not a skill: no SKILL.md directly in it.
    "skills/core/notes/README.md": "Notes",
    // Too deep: only folders directly inside a listed folder count.
    "skills/core/tdd/examples/SKILL.md": skillFile("example", "Nested."),
    "skills/extra/teach/SKILL.md": skillFile("teach", "Teach me."),
    // Left out by `exclude`, and by not being in a listed folder.
    "skills/extra/setup/SKILL.md": skillFile("setup", "Set up."),
    "skills/deprecated/old/SKILL.md": skillFile("old", "Old."),
  },
};

const rootLicense = {
  path: "LICENSE",
  folder: "",
  sha: blobSha(MIT_LICENSE),
  symlink: false,
};

describe("readSource", () => {
  it("reads the skills in the listed folders, with the repo's details", async () => {
    const { fetch } = fakeGitHub([repo]);

    const snapshot = await readSource(source, { fetch });

    expect(snapshot).toMatchObject({
      repo: "someone/skills",
      stars: 1234,
      license: "MIT",
      branch: "main",
      pushedAt: new Date("2026-12-10T08:00:00Z"),
    });
    expect(snapshot.skills).toEqual([
      {
        path: "skills/core/tdd",
        folder: "tdd",
        skillFile: skillFile("tdd", "Test first."),
        licenseFiles: [rootLicense],
      },
      {
        path: "skills/core/review",
        folder: "review",
        skillFile: skillFile("review", "Review code."),
        // Nearest first.
        licenseFiles: [
          {
            path: "skills/core/review/LICENSE.txt",
            folder: "skills/core/review",
            sha: blobSha(APACHE_LICENSE),
            symlink: false,
          },
          rootLicense,
        ],
      },
      {
        path: "skills/extra/teach",
        folder: "teach",
        skillFile: skillFile("teach", "Teach me."),
        licenseFiles: [rootLicense],
      },
    ]);
  });

  it("downloads only the SKILL.md files, all from the same commit", async () => {
    const { fetch, requests } = fakeGitHub([{ ...repo, sha: "c0ffee" }]);

    await readSource(source, { fetch });

    const raw = requests.filter((request) =>
      request.url.startsWith("https://raw.githubusercontent.com/"),
    );
    // License files are known by their SHA in the tree, so none is read.
    expect(raw.map((request) => request.url.split("/c0ffee/")[1])).toEqual([
      "skills/core/tdd/SKILL.md",
      "skills/core/review/SKILL.md",
      "skills/extra/teach/SKILL.md",
    ]);
    for (const request of raw) {
      expect(request.url).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/someone\/skills\/c0ffee\//,
      );
    }
  });

  it("sends the token to GitHub's two hosts, and nowhere else", async () => {
    const { fetch, requests } = fakeGitHub([repo]);

    await readSource(source, { fetch, token: "ghp_test-token" });

    expect(requests.length).toBeGreaterThan(3);
    for (const request of requests) {
      expect(new URL(request.url).host).toMatch(
        /^(api\.github\.com|raw\.githubusercontent\.com)$/,
      );
      expect(request.headers.authorization, request.url).toBe(
        "Bearer ghp_test-token",
      );
      expect(request.headers["user-agent"]).toBe("prompt-library-catalog-sync");
    }
  });

  it("says when GitHub turns down the token", async () => {
    const { fetch } = fakeGitHub([repo], () =>
      Response.json({ message: "Bad credentials" }, { status: 401 }),
    );

    await expect(
      readSource(source, { fetch, token: "ghp_expired" }),
    ).rejects.toThrow(BadTokenError);
  });

  it("finds every file that may hold terms, from the skill's folder up", async () => {
    const { fetch } = fakeGitHub([
      {
        ...repo,
        files: {
          ...repo.files,
          // At the root, in a folder above the skill, and in its own.
          "LICENSING.md": "The prompts are CC BY-NC 4.0.",
          "skills/NOTICE": "Attribution.",
          "skills/core/tdd/TermsOfUse.md": "No resale.",
          // REUSE's folder counts for the folder that holds it.
          "skills/core/tdd/LICENSES/CC-BY-NC-4.0.txt": "CC BY-NC 4.0",
          // Not on the way to any skill.
          "docs/LICENSE": "Docs: CC BY 4.0",
          "skills/deprecated/LICENSE": "Old.",
        },
      },
    ]);

    const { skills } = await readSource(source, { fetch });

    expect(
      skills.map((skill) =>
        skill.licenseFiles.map((file) => [file.path, file.folder]),
      ),
    ).toEqual([
      [
        ["skills/core/tdd/TermsOfUse.md", "skills/core/tdd"],
        ["skills/core/tdd/LICENSES/CC-BY-NC-4.0.txt", "skills/core/tdd"],
        ["skills/NOTICE", "skills"],
        ["LICENSE", ""],
        ["LICENSING.md", ""],
      ],
      [
        ["skills/core/review/LICENSE.txt", "skills/core/review"],
        ["skills/NOTICE", "skills"],
        ["LICENSE", ""],
        ["LICENSING.md", ""],
      ],
      [
        ["skills/NOTICE", "skills"],
        ["LICENSE", ""],
        ["LICENSING.md", ""],
      ],
    ]);
  });

  it("doesn't take a skill called legal for a folder of license files", async () => {
    const { fetch } = fakeGitHub([
      {
        ...repo,
        files: {
          ...repo.files,
          "skills/core/legal/SKILL.md": skillFile("legal", "Review contracts."),
          "skills/core/legal/LICENSE.txt": APACHE_LICENSE,
          "skills/core/legal/forms/NDA.md": "A form.",
        },
      },
    ]);

    const { skills } = await readSource(source, { fetch });

    const files = (folder: string) =>
      skills
        .find((skill) => skill.folder === folder)!
        .licenseFiles.map((file) => [file.path, file.folder]);
    // Its files are its own, not license files for the folder above.
    expect(files("tdd")).toEqual([["LICENSE", ""]]);
    expect(files("legal")).toEqual([
      ["skills/core/legal/LICENSE.txt", "skills/core/legal"],
      ["LICENSE", ""],
    ]);
  });

  it("marks a linked license file, and skips a linked SKILL.md", async () => {
    const { fetch } = fakeGitHub([
      {
        ...repo,
        symlinks: {
          "skills/core/review/LICENSE.md": "../../../LICENSE",
          "skills/extra/linked/SKILL.md": "../../core/tdd/SKILL.md",
        },
      },
    ]);

    const { skills } = await readSource(source, { fetch });

    expect(skills.map((skill) => skill.folder)).toEqual([
      "tdd",
      "review",
      "teach",
    ]);
    expect(skills[1]!.licenseFiles).toContainEqual({
      path: "skills/core/review/LICENSE.md",
      folder: "skills/core/review",
      sha: blobSha("../../../LICENSE"),
      symlink: true,
    });
  });

  it("treats a license GitHub can't name as none", async () => {
    const { fetch } = fakeGitHub([{ ...repo, license: "NOASSERTION" }]);

    expect((await readSource(source, { fetch })).license).toBeNull();
  });

  it("skips a skill file that's too large", async () => {
    const big = { ...repo, files: { ...repo.files } };
    big.files["skills/core/tdd/SKILL.md"] = "x".repeat(MAX_FILE_BYTES + 1);
    const { fetch } = fakeGitHub([big]);

    const { skills } = await readSource(source, { fetch });

    expect(skills.map((skill) => skill.folder)).toEqual(["review", "teach"]);
  });

  it("leaves out a skill file that isn't UTF-8 text", async () => {
    const encoded = { ...repo, files: { ...repo.files } };
    // UTF-16, and Windows-1252 with smart quotes.
    encoded.files["skills/core/tdd/SKILL.md"] = "-\u0000-\u0000-\u0000";
    encoded.files["skills/core/review/SKILL.md"] = new Uint8Array([
      0x93, 0x68, 0x69, 0x94,
    ]);
    const { fetch } = fakeGitHub([encoded]);

    const { skills } = await readSource(source, { fetch });

    expect(skills.map((skill) => skill.folder)).toEqual(["teach"]);
  });

  it("stops when none of the skills can be read, rather than hide them all", async () => {
    const garbled = { ...repo, files: { ...repo.files } };
    for (const path of Object.keys(garbled.files)) {
      if (path.endsWith("/SKILL.md")) garbled.files[path] = "-\u0000-\u0000";
    }
    const { fetch } = fakeGitHub([garbled]);

    await expect(readSource(source, { fetch })).rejects.toThrow(
      new GitHubError("None of the skills in someone/skills could be read."),
    );
  });

  it("reads each folder once, even when it's listed twice", async () => {
    const { fetch } = fakeGitHub([repo]);

    const { skills } = await readSource(
      { ...source, folders: ["skills/core", "skills/core"] },
      { fetch },
    );

    expect(skills.map((skill) => skill.folder)).toEqual(["tdd", "review"]);
  });

  it("stops when a listed folder is gone, rather than lose its skills", async () => {
    const { fetch } = fakeGitHub([repo]);

    await expect(
      readSource(
        { ...source, folders: ["skills/core", "skills/moved"] },
        { fetch },
      ),
    ).rejects.toThrow(
      new GitHubError(
        `There's no folder "skills/moved" in someone/skills any more.`,
      ),
    );
  });

  it("stops when it finds no skills at all", async () => {
    const { fetch } = fakeGitHub([repo]);

    await expect(
      readSource(
        { ...source, folders: ["skills/deprecated"], exclude: ["old"] },
        { fetch },
      ),
    ).rejects.toThrow(
      "Found no skills in someone/skills, in skills/deprecated.",
    );
  });

  it("stops when the repo is too big to list", async () => {
    const { fetch } = fakeGitHub([{ ...repo, truncated: true }]);

    await expect(readSource(source, { fetch })).rejects.toThrow(
      "someone/skills has too many files for GitHub to list at once.",
    );
  });

  it("says when GitHub's rate limit is reached, and when it resets", async () => {
    const { fetch } = fakeGitHub([repo], () =>
      Response.json(
        { message: "API rate limit exceeded" },
        {
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(
              Date.parse("2026-12-12T21:00:00Z") / 1000,
            ),
          },
        },
      ),
    );

    await expect(readSource(source, { fetch })).rejects.toThrow(
      "GitHub's rate limit was reached until 2026-12-12T21:00:00.000Z. Set GITHUB_TOKEN to raise it.",
    );
  });

  it("says how long GitHub asks it to wait", async () => {
    const limited = (status: number) =>
      readSource(source, {
        fetch: fakeGitHub([repo], (url) =>
          url.startsWith("https://raw.githubusercontent.com/")
            ? new Response("Too many requests", {
                status,
                headers: { "retry-after": "60" },
              })
            : undefined,
        ).fetch,
        token: "ghp_test-token",
      });

    for (const status of [429, 403]) {
      await expect(limited(status)).rejects.toThrow(
        "GitHub's rate limit was reached for 60 seconds.",
      );
    }
  });

  it("says when a download breaks off partway", async () => {
    const { fetch } = fakeGitHub([repo], (url) =>
      url.endsWith("/tdd/SKILL.md")
        ? new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode("---"));
                controller.error(new TypeError("terminated"));
              },
            }),
          )
        : undefined,
    );

    await expect(readSource(source, { fetch })).rejects.toThrow(
      new GitHubError(
        "Couldn't download /someone/skills/abc123/skills/core/tdd/SKILL.md from GitHub.",
      ),
    );
  });

  it("stops downloading once a file fails", async () => {
    const files: Record<string, string> = {};
    for (let index = 0; index < 40; index++) {
      files[`skills/core/skill-${index}/SKILL.md`] = skillFile("s", "S.");
    }
    const { fetch, requests } = fakeGitHub(
      [{ ...repo, files: { ...repo.files, ...files } }],
      (url) =>
        url.includes("/skill-0/")
          ? new Response("oops", { status: 502 })
          : undefined,
    );

    await expect(
      readSource({ ...source, folders: ["skills/core"] }, { fetch }),
    ).rejects.toThrow("GitHub answered 502");
    const raw = requests.filter((request) =>
      request.url.startsWith("https://raw.githubusercontent.com/"),
    );
    expect(raw.length).toBeLessThan(15);
  });

  it("says when the repo itself is gone", async () => {
    await expect(
      readSource({ ...source, repo: "someone/gone" }, fakeGitHub([repo])),
    ).rejects.toThrow(
      new RepoGoneError(
        "someone/gone is gone from GitHub, or is no longer public: GitHub has nothing at /repos/someone/gone.",
      ),
    );
    await expect(
      readSource(
        source,
        fakeGitHub([repo], (url) =>
          url.endsWith("/repos/someone/skills")
            ? new Response("Repository access blocked", { status: 451 })
            : undefined,
        ),
      ),
    ).rejects.toThrow(RepoGoneError);
    // A file that's missing is a failure like any other.
    await expect(
      readSource(
        source,
        fakeGitHub([repo], (url) =>
          url.includes("/git/trees/")
            ? new Response("Not Found", { status: 404 })
            : undefined,
        ),
      ),
    ).rejects.not.toThrow(RepoGoneError);
  });

  it("says what it couldn't find or reach", async () => {
    await expect(
      readSource(source, {
        fetch: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    ).rejects.toThrow("Couldn't reach GitHub for /repos/someone/skills.");

    await expect(
      readSource(
        source,
        fakeGitHub([repo], (url) =>
          url.includes("/branches/")
            ? new Response("oops", { status: 502 })
            : undefined,
        ),
      ),
    ).rejects.toThrow(
      "GitHub answered 502 for /repos/someone/skills/branches/main.",
    );
  });
});
