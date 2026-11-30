// Downloads an export in the browser. The export is fetched rather than opened
// as a link, so a problem shows as a message in the app instead of replacing
// the page with an error.

const OFFLINE = "Couldn’t export. Check your connection and try again.";
const FAILED = "Couldn’t export. Try again.";
const SIGNED_OUT = "You’ve been signed out. Sign in again, then export.";

export type DownloadResult =
  { ok: true; fileName: string } | { ok: false; message: string };

/** The file name in a Content-Disposition header, or the fallback. */
export function fileNameFrom(
  disposition: string | null,
  fallback: string,
): string {
  const name = disposition?.match(/filename="([^"]+)"/)?.[1]?.trim();
  return name || fallback;
}

/** Why an export failed, from the route's plain-text answer if it gave one. */
async function failureMessage(response: Response): Promise<string> {
  const type = response.headers.get("content-type") ?? "";
  if (!type.startsWith("text/plain")) return FAILED;
  const text = (await response.text().catch(() => "")).trim();
  return text && text.length <= 200 ? text : FAILED;
}

/**
 * Fetches the export at `href` and saves it with the name the server gave.
 * Resolves with the file name, or with a message saying what went wrong.
 */
export async function downloadExport(
  href: string,
  fallbackName: string,
): Promise<DownloadResult> {
  let response: Response;
  try {
    response = await fetch(href, { cache: "no-store" });
  } catch {
    return { ok: false, message: OFFLINE };
  }

  // A session that ended is sent to the sign-in page.
  if (response.redirected && new URL(response.url).pathname === "/sign-in") {
    return { ok: false, message: SIGNED_OUT };
  }
  if (!response.ok) {
    return { ok: false, message: await failureMessage(response) };
  }

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    return { ok: false, message: OFFLINE };
  }
  const fileName = fileNameFrom(
    response.headers.get("content-disposition"),
    fallbackName,
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start the download after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { ok: true, fileName };
}
