/**
 * Copies text to the clipboard. Uses the Clipboard API where it's available,
 * and falls back to a hidden text area for pages not served over HTTPS (for
 * example the app opened by IP address on a local network). Throws if the
 * browser refuses.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Copy was blocked.");
  } finally {
    textarea.remove();
  }
}
