// A stand-in for GitHub's API and raw file host, for tests of the catalog
// sync (PRO-57). Each repo is a map of file paths to their contents.

import { createHash } from "node:crypto";

import type { Fetch } from "@/lib/catalog/github";

export type FakeRepo = {
  repo: string;
  /** File paths and their contents: text, or bytes for other encodings. */
  files: Record<string, string | Uint8Array>;
  /** Symbolic links, by path, and the path each points to. */
  symlinks?: Record<string, string>;
  stars?: number;
  /** The repo's license as GitHub names it, such as "MIT" or "NOASSERTION". */
  license?: string | null;
  branch?: string;
  sha?: string;
  committedAt?: string;
  truncated?: boolean;
};

export type FakeRequest = { url: string; headers: Record<string, string> };

export const MIT_LICENSE = `MIT License

Copyright (c) 2026 Someone

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/** The start of the Apache License 2.0; the sync never reads license text. */
export const APACHE_LICENSE = `
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION
`;

/** A file's git blob SHA, as GitHub's tree gives it. */
export function blobSha(contents: string | Uint8Array): string {
  const bytes =
    typeof contents === "string" ? Buffer.from(contents, "utf8") : contents;
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

export function skillFile(name: string, description: string, body = "Do it.") {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
}

/**
 * A fetch that answers like GitHub for these repos. `override` can answer a
 * request first, for errors; returning undefined lets the fake answer.
 */
export function fakeGitHub(
  repos: FakeRepo[],
  override?: (
    url: string,
    headers: Record<string, string>,
  ) => Response | undefined,
) {
  const requests: FakeRequest[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    requests.push({ url, headers });
    return override?.(url, headers) ?? answer(repos, url);
  };
  return { fetch, requests };
}

function answer(repos: FakeRepo[], url: string): Response {
  const { host, pathname } = new URL(url);
  for (const fake of repos) {
    const branch = fake.branch ?? "main";
    const sha = fake.sha ?? "abc123";
    const api = `/repos/${fake.repo}`;
    if (host === "api.github.com") {
      if (pathname === api) {
        return Response.json({
          stargazers_count: fake.stars ?? 0,
          default_branch: branch,
          license:
            fake.license === undefined || fake.license === null
              ? null
              : { spdx_id: fake.license },
        });
      }
      if (pathname === `${api}/branches/${branch}`) {
        return Response.json({
          commit: {
            sha,
            commit: {
              committer: { date: fake.committedAt ?? "2026-12-01T00:00:00Z" },
            },
          },
        });
      }
      if (pathname === `${api}/git/trees/${sha}`) {
        return Response.json({
          tree: treeOf(fake),
          truncated: fake.truncated ?? false,
        });
      }
    }
    const rawPrefix = `/${fake.repo}/${sha}/`;
    if (
      host === "raw.githubusercontent.com" &&
      pathname.startsWith(rawPrefix)
    ) {
      const path = decodeURIComponent(pathname.slice(rawPrefix.length));
      // GitHub serves a link as the path it points to.
      const contents = fake.files[path] ?? fake.symlinks?.[path];
      if (contents !== undefined) {
        return new Response(
          typeof contents === "string" ? contents : new Uint8Array(contents),
        );
      }
    }
  }
  return Response.json({ message: "Not Found" }, { status: 404 });
}

function treeOf({ files, symlinks = {} }: FakeRepo) {
  const blobs: Record<string, string | Uint8Array> = { ...files, ...symlinks };
  const folders = new Set<string>();
  for (const path of Object.keys(blobs)) {
    const parts = path.split("/");
    for (let end = 1; end < parts.length; end++) {
      folders.add(parts.slice(0, end).join("/"));
    }
  }
  return [
    ...[...folders].map((path) => ({ path, type: "tree", mode: "040000" })),
    ...Object.entries(blobs).map(([path, contents]) => ({
      path,
      type: "blob",
      mode: path in symlinks ? "120000" : "100644",
      sha: blobSha(contents),
      size:
        typeof contents === "string"
          ? Buffer.byteLength(contents)
          : contents.length,
    })),
  ];
}
