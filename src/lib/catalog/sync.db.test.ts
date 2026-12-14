import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { prisma } from "@/lib/db";
import {
  APACHE_LICENSE,
  blobSha,
  fakeGitHub,
  type FakeRepo,
  MIT_LICENSE,
  skillFile,
} from "@/test/fake-github";

import type { CatalogSourceConfig } from "./sources";
import { syncCatalog } from "./sync";

// The daily catalog sync (PRO-57), against the test database and a fake
// GitHub. The catalog tables hold no user data, so each test starts them
// empty.

const source: CatalogSourceConfig = {
  key: "test-skills",
  repo: "someone/skills",
  folders: ["skills"],
  author: { name: "Someone", url: "https://github.com/someone" },
  tags: ["coding"],
  itemTags: { tdd: ["testing"] },
  itemVideos: {
    tdd: [
      {
        title: "TDD with an agent",
        url: "https://youtu.be/dQw4w9WgXcQ?t=90",
      },
      {
        title: "TDD 教程",
        url: "https://www.bilibili.com/video/BV1GJ411x7h7",
        thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
      },
    ],
  },
  licenses: { [blobSha(APACHE_LICENSE)]: "Apache-2.0" },
};

const TDD_VIDEOS = [
  {
    site: "youtube",
    id: "dQw4w9WgXcQ",
    title: "TDD with an agent",
    start: 90,
    thumbnail: null,
  },
  {
    site: "bilibili",
    id: "BV1GJ411x7h7",
    title: "TDD 教程",
    start: null,
    thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
  },
];

const other: CatalogSourceConfig = {
  ...source,
  key: "other-skills",
  repo: "other/skills",
  tags: [],
  itemTags: {},
  itemVideos: {},
  licenses: { [blobSha(MIT_LICENSE)]: "MIT" },
};

function repo(files: Record<string, string> = {}): FakeRepo {
  return {
    repo: "someone/skills",
    stars: 500,
    license: null,
    committedAt: "2026-12-10T08:00:00Z",
    files: {
      // Open license: copied.
      "skills/tdd/SKILL.md": skillFile("tdd", "Test first."),
      "skills/tdd/LICENSE": APACHE_LICENSE,
      // No license anywhere: link only.
      "skills/review/SKILL.md": skillFile("review", "Review code."),
      ...files,
    },
  };
}

const otherRepo: FakeRepo = {
  repo: "other/skills",
  stars: 7,
  license: "MIT",
  files: {
    LICENSE: MIT_LICENSE,
    "skills/teach/SKILL.md": skillFile("teach", "Teach me."),
  },
};

let clock = new Date("2026-12-12T05:00:00Z");
const now = () => clock;

const sync = (
  repos: FakeRepo[],
  sources = [source, other],
  override?: Parameters<typeof fakeGitHub>[1],
  options: Partial<Parameters<typeof syncCatalog>[0]> = {},
) =>
  syncCatalog({
    sources,
    fetch: fakeGitHub(repos, override).fetch,
    now,
    token: undefined,
    ...options,
  });

const failingTree = (url: string) =>
  url.includes("someone/skills/git/trees")
    ? new Response("oops", { status: 502 })
    : undefined;

const items = (sourceKey = source.key) =>
  prisma.catalogItem.findMany({
    where: { sourceKey },
    orderBy: { path: "asc" },
  });

beforeEach(async () => {
  clock = new Date("2026-12-12T05:00:00Z");
  await prisma.catalogSource.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.catalogSource.deleteMany();
  await prisma.$disconnect();
});

describe("syncCatalog", () => {
  it("fills in each source and its skills, copying only what it may", async () => {
    const report = await sync([repo(), otherRepo]);

    expect(report).toEqual({
      ok: true,
      sources: [
        { key: "test-skills", ok: true, items: 2, copied: 1, hidden: 0 },
        { key: "other-skills", ok: true, items: 1, copied: 1, hidden: 0 },
      ],
      warnings: [],
    });
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({
      repo: "someone/skills",
      stars: 500,
      license: null,
      pushedAt: new Date("2026-12-10T08:00:00Z"),
      syncedAt: clock,
      lastError: null,
      hiddenAt: null,
    });
    expect(await items()).toMatchObject([
      {
        path: "skills/review",
        name: "review",
        description: "Review code.",
        content: null,
        license: null,
        licenseUrl: null,
        tags: ["coding"],
        videos: [],
        hiddenAt: null,
      },
      {
        path: "skills/tdd",
        name: "tdd",
        content: skillFile("tdd", "Test first."),
        license: "Apache-2.0",
        url: "https://github.com/someone/skills/tree/main/skills/tdd",
        licenseUrl:
          "https://github.com/someone/skills/blob/main/skills/tdd/LICENSE",
        tags: ["coding", "testing"],
        videos: TDD_VIDEOS,
      },
    ]);
  });

  it("changes nothing when run again", async () => {
    await sync([repo(), otherRepo]);
    const before = await prisma.catalogItem.findMany({
      orderBy: { path: "asc" },
    });

    clock = new Date("2026-12-13T05:00:00Z");
    const report = await sync([repo(), otherRepo]);

    expect(report.ok).toBe(true);
    expect(
      await prisma.catalogItem.findMany({ orderBy: { path: "asc" } }),
    ).toEqual(before);
  });

  it("updates a skill's videos when the catalog file changes them", async () => {
    await sync([repo(), otherRepo]);
    const [, before] = await items();

    clock = new Date("2026-12-13T05:00:00Z");
    const reordered: CatalogSourceConfig = {
      ...source,
      itemVideos: { tdd: [...source.itemVideos!.tdd!].reverse() },
    };
    await sync([repo(), otherRepo], [reordered, other]);
    const [, after] = await items();
    expect(after!.videos).toEqual([...TDD_VIDEOS].reverse());
    expect(after!.updatedAt).not.toEqual(before!.updatedAt);

    await sync([repo(), otherRepo], [{ ...source, itemVideos: {} }, other]);
    const [, none] = await items();
    expect(none!.videos).toEqual([]);
  });

  it("updates a skill whose text changed", async () => {
    await sync([repo(), otherRepo]);

    await sync([
      repo({
        "skills/tdd/SKILL.md": skillFile("tdd", "Red, green, refactor."),
      }),
      otherRepo,
    ]);

    const tdd = (await items()).find((item) => item.path === "skills/tdd");
    expect(tdd).toMatchObject({
      description: "Red, green, refactor.",
      content: skillFile("tdd", "Red, green, refactor."),
    });
  });

  it("hides a skill the source dropped, and brings it back if it returns", async () => {
    await sync([repo(), otherRepo]);
    const [review] = await items();
    const dropped = repo();
    delete dropped.files["skills/review/SKILL.md"];

    clock = new Date("2026-12-13T05:00:00Z");
    const report = await sync([dropped, otherRepo]);

    expect(report.sources[0]).toMatchObject({ ok: true, items: 1, hidden: 1 });
    expect(
      await prisma.catalogItem.findUnique({ where: { id: review!.id } }),
    ).toMatchObject({ hiddenAt: clock });

    clock = new Date("2026-12-14T05:00:00Z");
    await sync([repo(), otherRepo]);

    // The same row, so anything that points to it keeps working.
    expect(
      await prisma.catalogItem.findUnique({ where: { id: review!.id } }),
    ).toMatchObject({ hiddenAt: null, name: "review" });
  });

  it("keeps a failed source's skills as they were, and says why", async () => {
    await sync([repo(), otherRepo]);
    const before = await items();

    clock = new Date("2026-12-13T05:00:00Z");
    const report = await sync(
      [repo(), otherRepo],
      [source, other],
      failingTree,
    );

    expect(report).toEqual({
      ok: false,
      sources: [
        {
          key: "test-skills",
          ok: false,
          error:
            "GitHub answered 502 for /repos/someone/skills/git/trees/abc123.",
        },
        // One failure doesn't stop the others.
        { key: "other-skills", ok: true, items: 1, copied: 1, hidden: 0 },
      ],
      warnings: [],
    });
    expect(await items()).toEqual(before);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({
      lastError:
        "GitHub answered 502 for /repos/someone/skills/git/trees/abc123.",
      syncedAt: new Date("2026-12-12T05:00:00Z"),
    });

    // The next sync that works clears the error.
    await sync([repo(), otherRepo]);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ lastError: null });
  });

  it("hides a source whose repo is gone, and drops its copies", async () => {
    await sync([repo(), otherRepo]);

    clock = new Date("2026-12-13T05:00:00Z");
    // Deleted, made private, or blocked for legal reasons.
    for (const status of [404, 451]) {
      const report = await sync([repo(), otherRepo], [source, other], (url) =>
        url.endsWith("/repos/someone/skills")
          ? new Response("Gone", { status })
          : undefined,
      );

      expect(report.sources[0]).toMatchObject({
        key: "test-skills",
        ok: false,
      });
      expect(
        await prisma.catalogSource.findUnique({ where: { key: source.key } }),
      ).toMatchObject({ hiddenAt: clock });
      expect(
        (await items()).map((item) => [item.path, item.hiddenAt, item.content]),
      ).toEqual([
        ["skills/review", clock, null],
        ["skills/tdd", clock, null],
      ]);
    }
    // The other source is untouched.
    expect((await items(other.key))[0]).toMatchObject({ hiddenAt: null });

    // If the repo comes back, so does everything.
    clock = new Date("2026-12-14T05:00:00Z");
    await sync([repo(), otherRepo]);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ hiddenAt: null, lastError: null });
    expect(
      (await items()).map((item) => [
        item.path,
        item.hiddenAt,
        item.content !== null,
      ]),
    ).toEqual([
      ["skills/review", null, false],
      ["skills/tdd", null, true],
    ]);
  });

  it("hides a source taken out of the catalog, with its skills", async () => {
    await sync([repo(), otherRepo]);

    clock = new Date("2026-12-13T05:00:00Z");
    await sync([repo()], [source]);

    expect(
      await prisma.catalogSource.findUnique({ where: { key: other.key } }),
    ).toMatchObject({ hiddenAt: clock });
    expect(await items(other.key)).toMatchObject([{ hiddenAt: clock }]);
    // The source still in the catalog is untouched.
    expect(await items()).toMatchObject([
      { hiddenAt: null },
      { hiddenAt: null },
    ]);

    // Put back in the catalog, it shows again.
    await sync([repo(), otherRepo]);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: other.key } }),
    ).toMatchObject({ hiddenAt: null });
    expect(await items(other.key)).toMatchObject([{ hiddenAt: null }]);
  });

  it("keeps going when a source can't be saved, and says why", async () => {
    await sync([repo(), otherRepo]);
    const before = await items();
    const errors: unknown[] = [];
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      new Error("Connection lost."),
    );

    clock = new Date("2026-12-13T05:00:00Z");
    const report = await sync([repo(), otherRepo], [source, other], undefined, {
      onError: (error) => errors.push(error),
    });

    expect(report.sources).toEqual([
      {
        key: "test-skills",
        ok: false,
        error: "Couldn't save this source: Connection lost.",
      },
      { key: "other-skills", ok: true, items: 1, copied: 1, hidden: 0 },
    ]);
    expect(errors).toEqual([new Error("Connection lost.")]);
    expect(await items()).toEqual(before);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({
      lastError: "Couldn't save this source: Connection lost.",
    });
  });

  it("carries on without a token GitHub turns down, and says so", async () => {
    const { fetch, requests } = fakeGitHub(
      [repo(), otherRepo],
      (_url, headers) =>
        headers.authorization
          ? Response.json({ message: "Bad credentials" }, { status: 401 })
          : undefined,
    );

    const report = await syncCatalog({
      sources: [source, other],
      fetch,
      now,
      token: "ghp_expired",
    });

    expect(report.ok).toBe(true);
    expect(report.warnings).toEqual([
      "GitHub turned down GITHUB_TOKEN: it has expired or been revoked. The sync ran without it.",
    ]);
    // Asked once with it, then never again.
    expect(
      requests.filter((request) => request.headers.authorization),
    ).toHaveLength(1);
  });

  it("leaves out a token that can't be sent, and says so", async () => {
    const { fetch, requests } = fakeGitHub([repo(), otherRepo]);

    const report = await syncCatalog({
      sources: [source, other],
      fetch,
      now,
      // Pasted with its line break.
      token: "ghp_pasted\n",
    });

    expect(report.ok).toBe(true);
    expect(report.warnings).toEqual([
      "GITHUB_TOKEN has characters a token can't have, so the sync ran without it.",
    ]);
    expect(requests.some((request) => request.headers.authorization)).toBe(
      false,
    );
  });

  it("moves a source to its new repo only once that repo reads", async () => {
    await sync([repo(), otherRepo]);
    const moved = { ...source, repo: "someone/new-skills" };

    await sync([repo(), otherRepo], [moved, other]);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ repo: "someone/skills" });

    await sync(
      [{ ...repo(), repo: "someone/new-skills" }, otherRepo],
      [moved, other],
    );
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ repo: "someone/new-skills", lastError: null });
  });

  it("says which license files need review, and keeps their skills as links", async () => {
    const report = await sync([
      repo({ "skills/review/LICENSE": MIT_LICENSE, "skills/NOTICE": "Hi." }),
      otherRepo,
    ]);

    expect(report.ok).toBe(true);
    expect(report.warnings).toEqual([
      `test-skills: 2 license files need review before the skills they cover can be copied: skills/NOTICE (${blobSha("Hi.")}), skills/review/LICENSE (${blobSha(MIT_LICENSE)}). Approve them in src/lib/catalog/sources.ts.`,
    ]);
    // skills/NOTICE covers tdd too, so neither is copied.
    expect(
      (await items()).map((item) => [item.path, item.content !== null]),
    ).toEqual([
      ["skills/review", false],
      ["skills/tdd", false],
    ]);
  });

  it("shows a source only once it has synced", async () => {
    // New, and failing: there's nothing to show.
    await sync([repo(), otherRepo], [source, other], failingTree);
    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ hiddenAt: clock, syncedAt: null });

    await sync([repo(), otherRepo]);
    // Taken out of the catalog, then put back while it's failing.
    clock = new Date("2026-12-13T05:00:00Z");
    await sync([otherRepo], [other]);
    clock = new Date("2026-12-14T05:00:00Z");
    await sync([repo(), otherRepo], [source, other], failingTree);

    expect(
      await prisma.catalogSource.findUnique({ where: { key: source.key } }),
    ).toMatchObject({ hiddenAt: new Date("2026-12-13T05:00:00Z") });
    expect(await items()).toMatchObject([
      { hiddenAt: new Date("2026-12-13T05:00:00Z") },
      { hiddenAt: new Date("2026-12-13T05:00:00Z") },
    ]);
  });
});
