import { Download, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ExportLink } from "@/components/import-export/export-link";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CLAUDE_ERROR_MESSAGES, isClaudeSetUp } from "@/lib/ai/claude";
import { getMyUsageSummary } from "@/lib/ai/queries";
import { limitMessage } from "@/lib/ai/usage";
import { formatCost, pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<UsageSkeleton />}>
        <AiUsage />
      </Suspense>
      <ImportExport />
    </div>
  );
}

function ImportExport() {
  const outline = buttonVariants({ variant: "outline" });
  return (
    <section aria-labelledby="import-export" className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <h2 id="import-export" className="text-lg font-semibold">
          Import and export
        </h2>
        <p className="text-sm text-muted-foreground">
          Download your prompts whenever you like, or bring in prompts from
          elsewhere.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-xl border p-4">
          <h3 className="font-medium">Export your library</h3>
          <p className="flex-1 text-sm text-muted-foreground">
            Every prompt with its folder, category and tags. A JSON file keeps
            everything and can be imported again; Markdown is a file for each
            prompt, to read in other apps. Claude Code commands go in a
            repository, so each prompt runs as a /command there. To export one
            folder, use Export on its page.
          </p>
          <div className="flex flex-wrap gap-2">
            <ExportLink type="json" className={outline}>
              <Download data-icon="inline-start" aria-hidden />
              JSON file
            </ExportLink>
            <ExportLink type="markdown" className={outline}>
              <Download data-icon="inline-start" aria-hidden />
              Markdown (.zip)
            </ExportLink>
            <ExportLink type="claude-code" className={outline}>
              <Download data-icon="inline-start" aria-hidden />
              Claude Code (.zip)
            </ExportLink>
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border p-4">
          <h3 className="font-medium">Import prompts</h3>
          <p className="flex-1 text-sm text-muted-foreground">
            From a Prompt Library export, Markdown or text files, or text you
            paste. You’ll see what it adds before anything changes.
          </p>
          <Link href="/import" className={`${outline} w-fit`}>
            <Upload data-icon="inline-start" aria-hidden />
            Import prompts
          </Link>
        </div>
      </div>
    </section>
  );
}

const featureNames: Record<string, string> = {
  optimize: "Optimize",
  "test-run": "Test runs",
};

const month = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const count = (n: number) => n.toLocaleString("en");

async function AiUsage() {
  const usage = await getMyUsageSummary();
  const now = new Date();
  const { daily } = usage;
  const atLimit = daily.used >= daily.limit;

  return (
    <section aria-labelledby="ai-usage" className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <h2 id="ai-usage" className="text-lg font-semibold">
          AI usage
        </h2>
        <p className="text-sm text-muted-foreground">
          Your requests to Claude from Optimize and Test run, with costs
          estimated from list prices.
          {isClaudeSetUp() ? "" : ` ${CLAUDE_ERROR_MESSAGES.not_set_up}`}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border p-4">
          <h3 className="text-sm text-muted-foreground">
            {month.format(usage.monthStart)}
          </h3>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {formatCost(usage.cost)}
          </p>
          <p className="text-sm text-muted-foreground">
            estimated, for {pluralize(usage.calls, "request")}
          </p>
        </div>
        <div className="rounded-xl border p-4">
          <h3 className="text-sm text-muted-foreground">Last 24 hours</h3>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {count(daily.used)}
            <span className="text-base font-normal text-muted-foreground">
              {" "}
              of {count(daily.limit)}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            {atLimit
              ? limitMessage(daily, now)
              : "requests used. Each one counts toward the limit for 24 hours."}
          </p>
        </div>
      </div>

      {usage.features.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Requests and estimated cost by feature this month
            </caption>
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Feature
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Requests
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Tokens in
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Tokens out
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Estimated cost
                </th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {usage.features.map((feature) => (
                <tr key={feature.feature}>
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {featureNames[feature.feature] ?? feature.feature}
                  </th>
                  <td className="px-4 py-2 text-right">
                    {count(feature.calls)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {count(feature.inputTokens + feature.cachedTokens)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {count(feature.outputTokens)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {formatCost(feature.cost)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No requests this month yet.
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        {usage.unpriced > 0
          ? `${pluralize(usage.unpriced, "request")} used a model with no price set, so ${usage.unpriced === 1 ? "it isn't" : "they aren't"} in the estimate. `
          : ""}
        Estimates use the list prices in src/lib/ai/prices.json; your Anthropic
        bill is what counts. Months start on the 1st in UTC.
      </p>
    </section>
  );
}

function UsageSkeleton() {
  return (
    <div
      className="max-w-3xl space-y-4"
      aria-busy="true"
      role="status"
      aria-label="Loading AI usage"
    >
      <Skeleton className="h-6 w-32" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
      <Skeleton className="h-32 rounded-xl" />
    </div>
  );
}
