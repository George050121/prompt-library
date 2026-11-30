import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";

import { SidebarSectionBoundary, UserMenuBoundary } from "./section-errors";

// A part of the shell that fails to load until `failing` is turned off.
let failing = true;
function Flaky({ children }: { children: React.ReactNode }) {
  if (failing) throw new Error("database is down");
  return <>{children}</>;
}

beforeEach(() => {
  failing = true;
  // React logs the errors these boundaries catch.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SidebarSectionBoundary", () => {
  it("shows that the section couldn't load, and tries again", async () => {
    render(
      <SidebarProvider>
        <SidebarSectionBoundary title="Folders">
          <Flaky>
            <p>Work</p>
          </Flaky>
        </SidebarSectionBoundary>
        <p>The rest of the sidebar</p>
      </SidebarProvider>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t load folders.",
    );
    expect(screen.getByText("The rest of the sidebar")).toBeInTheDocument();

    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Work")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the section when it loads", () => {
    failing = false;
    render(
      <SidebarProvider>
        <SidebarSectionBoundary title="Tags">
          <Flaky>
            <p>#email</p>
          </Flaky>
        </SidebarSectionBoundary>
      </SidebarProvider>,
    );

    expect(screen.getByText("#email")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("UserMenuBoundary", () => {
  it("shows a button to try loading the account again", async () => {
    render(
      <UserMenuBoundary>
        <Flaky>
          <button type="button">Account</button>
        </Flaky>
      </UserMenuBoundary>,
    );

    const retry = screen.getByRole("button", {
      name: "Couldn’t load your account. Try again",
    });
    failing = false;
    await userEvent.click(retry);
    expect(
      await screen.findByRole("button", { name: "Account" }),
    ).toBeInTheDocument();
  });
});
