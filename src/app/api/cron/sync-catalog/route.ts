import { syncCatalog } from "@/lib/catalog/sync";
import { isCronRequest } from "@/lib/cron";
import { SENTRY_DSN } from "@/lib/monitoring";

// Brings Discover's catalog up to date from GitHub (PRO-57). Vercel Cron
// calls it daily (see vercel.json and src/lib/cron.ts). The other sources are
// still synced when one fails, and the failed one keeps what it had. A failure
// answers 500 and goes to Sentry when monitoring is on; each source's last
// error is also kept in CatalogSource.lastError.

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const Sentry = SENTRY_DSN ? await import("@sentry/nextjs") : null;
  const report = await syncCatalog({
    onError(error) {
      console.error("Catalog sync:", error);
      Sentry?.captureException(error);
    },
  });
  if (!report.ok || report.warnings.length > 0) {
    const message = report.ok
      ? "Catalog sync: finished, with a warning."
      : "Catalog sync: a source failed.";
    console.error(message, JSON.stringify(report));
    Sentry?.captureMessage(message, {
      level: report.ok ? "warning" : "error",
      extra: {
        failed: report.sources.filter((source) => !source.ok),
        warnings: report.warnings,
      },
    });
  }
  // Send it before the function is frozen after answering.
  await Sentry?.flush(2000);
  return Response.json(report, { status: report.ok ? 200 : 500 });
}
