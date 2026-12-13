// Who made a catalog item and where it came from (PRO-58), for Discover's
// cards and pages and for the copies people take. Discover always credits
// the author and links to the source and its license (see ./license.ts).

import { CATALOG_SOURCES } from "./sources";

export type CatalogAuthor = {
  name: string;
  /** Their page, such as "https://github.com/mattpocock". */
  url: string;
  /** Their GitHub picture, or null when their page isn't on GitHub. */
  avatarUrl: string | null;
};

// A GitHub account's login: letters, digits and single hyphens.
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** The login in a GitHub account's URL, or null if it isn't one. */
function githubLogin(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "github.com") {
    return null;
  }
  const login = parsed.pathname.replace(/^\/|\/$/g, "");
  return GITHUB_LOGIN.test(login) ? login : null;
}

/**
 * The picture of the GitHub account at `url`, such as
 * "https://avatars.githubusercontent.com/mattpocock?s=96", or null if the
 * URL isn't a GitHub account's. The Content Security Policy allows that host.
 */
export function githubAvatarUrl(url: string): string | null {
  const login = githubLogin(url);
  return login
    ? `https://avatars.githubusercontent.com/${encodeURIComponent(login)}?s=96`
    : null;
}

/**
 * Who made a source's items: as the catalog file names them, or for a source
 * it no longer lists, the owner of its repo on GitHub.
 */
export function catalogAuthor(sourceKey: string, repo: string): CatalogAuthor {
  const config = CATALOG_SOURCES.find((source) => source.key === sourceKey);
  const owner = repo.split("/")[0] || repo;
  const { name, url } = config?.author ?? {
    name: owner,
    url: `https://github.com/${encodeURIComponent(owner)}`,
  };
  return { name, url, avatarUrl: githubAvatarUrl(url) };
}

/** A repo's page on GitHub, from its "owner/name". */
export function repoUrl(repo: string): string {
  return `https://github.com/${repo.split("/").map(encodeURIComponent).join("/")}`;
}
