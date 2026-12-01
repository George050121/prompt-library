import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

import { securityHeaders } from "./src/lib/security-headers";

export default function config(phase: string): NextConfig {
  return {
    cacheComponents: true,
    partialPrefetching: true,
    // No "X-Powered-By: Next.js" on every response.
    poweredByHeader: false,
    // Sentry's server SDK loads parts of itself at runtime, which bundling
    // breaks, so it's left to Node.js to load (see src/lib/monitoring.ts).
    serverExternalPackages: ["@sentry/nextjs"],
    async headers() {
      return [
        {
          source: "/:path*",
          headers: securityHeaders({
            dev: phase === PHASE_DEVELOPMENT_SERVER,
            sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN?.trim(),
          }),
        },
      ];
    },
    turbopack: {
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
      },
    },
  };
}
