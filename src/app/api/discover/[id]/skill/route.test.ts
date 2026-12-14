// @vitest-environment node

import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type CatalogItemDetails,
  getCatalogItem,
} from "@/lib/catalog/discover";
import { getCurrentUser } from "@/lib/session";

import { GET } from "./route";

vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/catalog/discover", () => ({ getCatalogItem: vi.fn() }));

const user = vi.mocked(getCurrentUser);
const getItem = vi.mocked(getCatalogItem);

const SKILL = "---\nname: grill-me\n---\n\nAsk one question at a time.\n";

const item: CatalogItemDetails = {
  id: "c1",
  name: "grill-me",
  description: "Interview me about a plan.",
  license: "MIT",
  tags: ["planning"],
  source: { key: "mattpocock-skills", repo: "mattpocock/skills", stars: 900 },
  author: {
    name: "Matt Pocock",
    url: "https://github.com/mattpocock",
    avatarUrl: null,
  },
  path: "skills/productivity/grill-me",
  content: SKILL,
  url: "https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me",
  licenseUrl: "https://github.com/mattpocock/skills/blob/main/LICENSE",
  syncedAt: null,
  videos: [],
  videoCount: 0,
};

function get(id = "c1") {
  const request = new Request(`http://localhost/api/discover/${id}/skill`);
  return GET(request as NextRequest, { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  user.mockResolvedValue({ id: "u1" } as Awaited<
    ReturnType<typeof getCurrentUser>
  >);
  getItem.mockResolvedValue(item);
});

describe("GET /api/discover/[id]/skill", () => {
  it("downloads the skill as a zip for Claude Code", async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="prompt-library-claude-code-grill-me-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    // The zip stores its files as they are.
    const zip = Buffer.from(await response.arrayBuffer()).toString("utf8");
    expect(zip).toContain(".claude/skills/grill-me/SKILL.md");
    expect(zip).toContain(SKILL);
    expect(zip).toContain(
      "- Author: Matt Pocock, https://github.com/mattpocock",
    );
  });

  it("sends someone signed out to sign in, then back to the entry", async () => {
    user.mockResolvedValue(null);

    const response = await get();

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "http://localhost/sign-in?callbackURL=%2Fdiscover%2Fc1",
    );
    expect(getItem).not.toHaveBeenCalled();
  });

  it("says so when the entry isn't on Discover", async () => {
    getItem.mockResolvedValue(null);

    const response = await get("gone");

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("This skill is no longer on Discover.");
  });

  it("won't export a skill whose license keeps it a link", async () => {
    getItem.mockResolvedValue({ ...item, content: null, license: null });

    const response = await get();

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(await response.text()).toBe(
      "This skill’s license doesn’t let Prompt Library copy it. Get it from its source.",
    );
  });
});
