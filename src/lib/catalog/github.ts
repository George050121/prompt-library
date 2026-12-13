// Reads a catalog source from GitHub (PRO-57): the repo's stars and license,
// each skill's SKILL.md, and which license files cover it, all from one
// commit so they match. Takes `fetch` as an argument, so tests can stand in
// for GitHub.
//
// Uses three API requests per source (the repo, its branch and the file
// tree), then one request per SKILL.md to raw.githubusercontent.com. License
// files aren't downloaded: the tree gives each file's git blob SHA, which is
// what ./sources.ts approves. Both hosts limit requests by IP address without
// a token, and on Vercel that address is shared with other sites, so
// production needs GITHUB_TOKEN; it goes to these two GitHub hosts only.

import { isLicenseFolderName, isLicenseLikeFileName } from "./license";
import type { CatalogSourceConfig } from "./sources";

export type Fetch = typeof fetch;

export type RepoSnapshot = {
  repo: string;
  stars: number;
  /** The repo's license as GitHub names it (an SPDX id), or null. */
  license: string | null;
  branch: string;
  /** When the branch's latest commit was made. */
  pushedAt: Date | null;
  skills: SkillSnapshot[];
};

export type SkillSnapshot = {
  /** The skill's folder, such as "skills/productivity/grill-me". */
  path: string;
  /** The folder's own name, such as "grill-me". */
  folder: string;
  /** The SKILL.md, as published. */
  skillFile: string;
  /**
   * Every file that may hold terms for this skill: in its own folder and in
   * each folder above it up to the repo's root, nearest first. Files in a
   * folder such as "LICENSES" count for the folder that holds it.
   */
  licenseFiles: LicenseFile[];
};

export type LicenseFile = {
  path: string;
  /** The folder it holds terms for: its own, or the one above "LICENSES". */
  folder: string;
  /** Its git blob SHA, as GitHub's tree gives it. */
  sha: string;
  /**
   * A symbolic link, whose SHA is that of the path it points to, not of
   * the file there, so it can never be approved.
   */
  symlink: boolean;
};

/** Why reading a source failed, in words to show whoever runs the sync. */
export class GitHubError extends Error {
  override name = "GitHubError";
}

/** GitHub turned down the token: it has expired or been revoked. */
export class BadTokenError extends GitHubError {
  override name = "BadTokenError";
}

class NotFoundError extends GitHubError {
  override name = "NotFoundError";
}

/**
 * The repo is gone: deleted, made private, or blocked for legal reasons.
 * Unlike other failures, its copies shouldn't stay on show.
 */
export class RepoGoneError extends GitHubError {
  override name = "RepoGoneError";
}

class UnavailableError extends GitHubError {
  override name = "UnavailableError";
}

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const TIMEOUT_MS = 15_000;
/** Files larger than this are skipped. Skills are a few kilobytes. */
export const MAX_FILE_BYTES = 512 * 1024;
// A few files at a time: quicker than one by one, and polite to GitHub.
const CONCURRENCY = 6;
// The tree's mode for a symbolic link.
const SYMLINK = "120000";

type TreeEntry = {
  path: string;
  type: string;
  mode?: string;
  sha?: string;
  size?: number;
};

type Context = { fetch: Fetch; token?: string; signal: AbortSignal };

export async function readSource(
  source: CatalogSourceConfig,
  { fetch, token }: { fetch: Fetch; token?: string },
): Promise<RepoSnapshot> {
  // Stops the remaining downloads once one fails.
  const controller = new AbortController();
  const context: Context = { fetch, token, signal: controller.signal };
  const api = <T>(path: string) => getJson<T>(context, `${API}${path}`);

  const repo = await api<{
    stargazers_count: number;
    default_branch: string;
    license: { spdx_id: string | null } | null;
  }>(`/repos/${source.repo}`).catch((error: unknown) => {
    // Only for the repo itself: a file that's missing may be a moment's
    // inconsistency on GitHub's side.
    if (error instanceof NotFoundError || error instanceof UnavailableError) {
      throw new RepoGoneError(
        `${source.repo} is gone from GitHub, or is no longer public: ${error.message}`,
      );
    }
    throw error;
  });
  const spdx = repo.license?.spdx_id;
  // GitHub says NOASSERTION or OTHER for a license file it can't name.
  const license =
    spdx && spdx !== "NOASSERTION" && spdx !== "OTHER" ? spdx : null;

  const branch = await api<{
    commit: { sha: string; commit: { committer: { date: string } | null } };
  }>(
    `/repos/${source.repo}/branches/${encodeURIComponent(repo.default_branch)}`,
  );
  const sha = branch.commit.sha;
  const tree = await api<{ tree: TreeEntry[]; truncated: boolean }>(
    `/repos/${source.repo}/git/trees/${sha}?recursive=1`,
  );
  if (tree.truncated) {
    throw new GitHubError(
      `${source.repo} has too many files for GitHub to list at once.`,
    );
  }

  const blobs = new Map(
    tree.tree
      .filter((entry) => entry.type === "blob")
      .map((entry) => [entry.path, entry]),
  );
  const folders = new Set(
    tree.tree
      .filter((entry) => entry.type === "tree")
      .map((entry) => entry.path),
  );
  // Every folder with a skill somewhere in it, the root included.
  const holdsSkill = new Set<string>();
  for (const path of blobs.keys()) {
    if (path !== "SKILL.md" && !path.endsWith("/SKILL.md")) continue;
    for (let folder = parentOf(path); ; folder = parentOf(folder)) {
      holdsSkill.add(folder);
      if (folder === "") break;
    }
  }
  // The license files that count for each folder, by the folder's path.
  const licenseFiles = new Map<string, LicenseFile[]>();
  for (const blob of blobs.values()) {
    const owner = licenseOwner(blob.path, holdsSkill);
    if (owner === null) continue;
    licenseFiles.set(owner, [
      ...(licenseFiles.get(owner) ?? []),
      {
        path: blob.path,
        folder: owner,
        sha: blob.sha ?? "",
        symlink: blob.mode === SYMLINK,
      },
    ]);
  }
  const coveringLicenses = (path: string): LicenseFile[] => {
    const files: LicenseFile[] = [];
    for (let folder = path; ; folder = parentOf(folder)) {
      files.push(...(licenseFiles.get(folder) ?? []));
      if (folder === "") return files;
    }
  };

  const found: { path: string; folder: string }[] = [];
  for (const parent of new Set(source.folders)) {
    if (!folders.has(parent)) {
      // Most likely the repo was reorganized. Stop rather than hide every
      // skill that was in this folder; the catalog file needs updating.
      throw new GitHubError(
        `There's no folder "${parent}" in ${source.repo} any more.`,
      );
    }
    for (const entry of tree.tree) {
      const folder = childFolder(parent, entry.path);
      if (
        entry.type !== "tree" ||
        folder === null ||
        source.exclude?.includes(folder)
      ) {
        continue;
      }
      const skillFile = blobs.get(`${entry.path}/SKILL.md`);
      // A link's text is the path it points to, not the skill.
      if (!skillFile || skillFile.mode === SYMLINK) continue;
      if ((skillFile.size ?? 0) > MAX_FILE_BYTES) continue;
      found.push({ path: entry.path, folder });
    }
  }
  if (found.length === 0) {
    throw new GitHubError(
      `Found no skills in ${source.repo}, in ${source.folders.join(", ")}.`,
    );
  }

  let skills: (SkillSnapshot | null)[];
  try {
    skills = await mapLimit(found, CONCURRENCY, async (skill) => {
      const skillFile = await getText(
        context,
        `${RAW}/${source.repo}/${sha}/${encodePath(`${skill.path}/SKILL.md`)}`,
      );
      // A file that isn't text is left out, like one that's too large.
      if (skillFile === null) return null;
      return {
        path: skill.path,
        folder: skill.folder,
        skillFile,
        licenseFiles: coveringLicenses(skill.path),
      };
    });
  } finally {
    controller.abort();
  }
  const readable = skills.filter((skill) => skill !== null);
  if (readable.length === 0) {
    // Rather than hide every item the source had.
    throw new GitHubError(
      `None of the skills in ${source.repo} could be read.`,
    );
  }

  const committed = new Date(branch.commit.commit.committer?.date ?? NaN);
  return {
    repo: source.repo,
    stars: repo.stargazers_count,
    license,
    branch: repo.default_branch,
    pushedAt: Number.isNaN(committed.getTime()) ? null : committed,
    skills: readable,
  };
}

/**
 * The folder a file holds terms for, or null if it holds none: its own
 * folder for a file named like "LICENSE" or "NOTICE.md", or the folder that
 * holds a "LICENSES" folder for any file inside it. A folder with a skill in
 * it is never a "LICENSES" folder, even if it's called "legal".
 */
function licenseOwner(path: string, holdsSkill: Set<string>): string | null {
  const parts = path.split("/");
  const name = parts.pop()!;
  const licenseFolder = parts.findIndex(
    (part, index) =>
      isLicenseFolderName(part) &&
      !holdsSkill.has(parts.slice(0, index + 1).join("/")),
  );
  if (licenseFolder !== -1) return parts.slice(0, licenseFolder).join("/");
  return isLicenseLikeFileName(name) ? parts.join("/") : null;
}

/** The name of `path`'s folder if it's directly inside `parent`, else null. */
function childFolder(parent: string, path: string): string | null {
  if (!path.startsWith(`${parent}/`)) return null;
  const rest = path.slice(parent.length + 1);
  return rest && !rest.includes("/") ? rest : null;
}

/** The folder that holds `path`; "" for the repo's root. */
function parentOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), 0));
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function request(
  { fetch, token, signal }: Context,
  url: string,
  headers: Record<string, string>,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": "prompt-library-catalog-sync",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      cache: "no-store",
    });
  } catch {
    throw new GitHubError(`Couldn't reach GitHub for ${shortUrl(url)}.`);
  }
  if (response.ok) return response;

  if (response.status === 401 && token) {
    throw new BadTokenError(
      "GitHub turned down GITHUB_TOKEN: it has expired or been revoked.",
    );
  }
  const retryAfter = Number(response.headers.get("retry-after"));
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" ||
        response.headers.has("retry-after")))
  ) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const when =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? ` for ${retryAfter} seconds`
        : Number.isFinite(reset) && reset > 0
          ? ` until ${new Date(reset * 1000).toISOString()}`
          : "";
    throw new GitHubError(
      `GitHub's rate limit was reached${when}.` +
        (token ? "" : " Set GITHUB_TOKEN to raise it."),
    );
  }
  if (response.status === 404) {
    throw new NotFoundError(`GitHub has nothing at ${shortUrl(url)}.`);
  }
  if (response.status === 451) {
    throw new UnavailableError(
      `GitHub has blocked ${shortUrl(url)} for legal reasons.`,
    );
  }
  throw new GitHubError(
    `GitHub answered ${response.status} for ${shortUrl(url)}.`,
  );
}

async function getJson<T>(context: Context, url: string): Promise<T> {
  const response = await request(context, url, {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  });
  try {
    return (await response.json()) as T;
  } catch {
    throw new GitHubError(
      `GitHub sent something unreadable for ${shortUrl(url)}.`,
    );
  }
}

/** A file's text, or null if it's too large or isn't UTF-8 text. */
async function getText(context: Context, url: string): Promise<string | null> {
  const response = await request(context, url, {});
  let bytes: ArrayBuffer;
  try {
    bytes = await response.arrayBuffer();
  } catch {
    // The connection dropped, or timed out, partway through.
    throw new GitHubError(`Couldn't download ${shortUrl(url)} from GitHub.`);
  }
  if (bytes.byteLength > MAX_FILE_BYTES) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  // A NUL means another encoding, such as UTF-16, and Postgres can't store it.
  return text.includes("\u0000") ? null : text;
}

/** The URL without its host, for messages. */
function shortUrl(url: string): string {
  const { pathname } = new URL(url);
  return pathname;
}

/**
 * Like Promise.all over items.map(task), running at most `limit` at once.
 * After a task fails, no new ones start.
 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await task(items[index]!);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}
