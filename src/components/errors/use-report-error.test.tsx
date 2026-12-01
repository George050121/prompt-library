import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@/lib/sentry-client", () => ({ captureException }));

// SENTRY_DSN is read when the module loads, so each test loads it afresh
// with the environment it needs.
async function loadHook(dsn: string) {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
  vi.resetModules();
  return (await import("./use-report-error")).useReportError;
}

beforeEach(() => {
  captureException.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("useReportError", () => {
  it("reports an error from the browser when monitoring is on", async () => {
    const useReportError = await loadHook("https://abc@o1.ingest.sentry.io/2");
    const error = new Error("Cannot read properties of undefined");

    renderHook(() => useReportError(error));

    await waitFor(() => expect(captureException).toHaveBeenCalledWith(error));
  });

  it("leaves out server errors, which the server reported", async () => {
    const useReportError = await loadHook("https://abc@o1.ingest.sentry.io/2");
    const error = Object.assign(new Error("hidden"), { digest: "2915364" });

    renderHook(() => useReportError(error));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(captureException).not.toHaveBeenCalled();
  });

  it("does nothing when monitoring is off", async () => {
    const useReportError = await loadHook("");

    renderHook(() => useReportError(new Error("x")));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(captureException).not.toHaveBeenCalled();
  });
});
