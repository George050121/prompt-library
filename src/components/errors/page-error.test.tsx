import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { errorDigest } from "./error-digest";
import { PageError } from "./page-error";

let pathname = "/folders/f1";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

beforeEach(() => {
  pathname = "/folders/f1";
});

describe("errorDigest", () => {
  it("reads the id Next.js gives a server error", () => {
    expect(errorDigest(Object.assign(new Error("x"), { digest: "123" }))).toBe(
      "123",
    );
  });

  it("is undefined for anything else", () => {
    expect(errorDigest(new Error("x"))).toBeUndefined();
    expect(errorDigest(Object.assign(new Error("x"), { digest: "" }))).toBe(
      undefined,
    );
    expect(errorDigest("oops")).toBeUndefined();
    expect(errorDigest(null)).toBeUndefined();
  });
});

describe("PageError", () => {
  it("says the page couldn't load, with a way to retry and a way back", async () => {
    const retry = vi.fn();
    render(<PageError error={new Error("boom")} retry={retry} />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "This page couldn’t load",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All prompts" })).toHaveAttribute(
      "href",
      "/",
    );
    // The error's own message may hold details, so it isn't shown.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("doesn't offer the library when that's the page that failed", () => {
    pathname = "/";
    render(<PageError error={new Error("boom")} retry={vi.fn()} />);

    expect(
      screen.queryByRole("link", { name: "All prompts" }),
    ).not.toBeInTheDocument();
  });

  it("shows the error's id, to find it in the server's logs", () => {
    render(
      <PageError
        error={Object.assign(new Error("hidden"), { digest: "4242" })}
        retry={vi.fn()}
      />,
    );

    expect(screen.getByText("4242")).toBeInTheDocument();
  });
});
