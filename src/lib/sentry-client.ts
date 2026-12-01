// The parts of Sentry's SDK the browser uses, loaded on demand by
// src/instrumentation-client.ts and useReportError. Importing just these,
// rather than the whole SDK, keeps the download smaller.
export { captureException, init } from "@sentry/nextjs";
