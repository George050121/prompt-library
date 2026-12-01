import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import {
  SidebarMenuButton,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

import { SidebarPromptCount } from "./sidebar-count";
import { SkipLink } from "./skip-link";

describe("SidebarPromptCount", () => {
  it("is read after the row's name, with what it counts", () => {
    render(
      <>
        <a href="#work">
          <span>Work</span>
          <SidebarPromptCount count={3} />
        </a>
        <a href="#drafts">
          <span>Drafts</span>
          <SidebarPromptCount count={1} />
        </a>
      </>,
    );

    // The name starts with the text on screen, "Work 3", for voice control.
    expect(
      screen.getByRole("link", { name: "Work 3 prompts" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Drafts 1 prompt" }),
    ).toBeInTheDocument();
  });
});

describe("SkipLink", () => {
  it("moves focus past the sidebar to the page, without changing the address", () => {
    render(
      <>
        <SkipLink targetId="content" />
        <nav>
          <a href="#work">Work</a>
        </nav>
        <div id="content" tabIndex={-1}>
          The page
        </div>
      </>,
    );

    const link = screen.getByRole("link", { name: "Skip to content" });
    const click = fireEvent.click(link);

    expect(click).toBe(false); // The link itself isn't followed.
    expect(document.getElementById("content")).toHaveFocus();
  });

  it("is the first thing Tab reaches", async () => {
    render(
      <>
        <SkipLink targetId="content" />
        <a href="#work">Work</a>
      </>,
    );

    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  });
});

describe("SidebarTrigger", () => {
  it("says whether the sidebar is showing", async () => {
    render(
      <SidebarProvider>
        <SidebarTrigger />
      </SidebarProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Toggle Sidebar" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

describe("SidebarMenuButton", () => {
  it("doesn't open its tooltip while the sidebar shows the labels", async () => {
    render(
      <SidebarProvider>
        <SidebarMenuButton tooltip="Favorites">Favorites</SidebarMenuButton>
      </SidebarProvider>,
    );

    // A tooltip that opened, even hidden, would take the first Escape.
    await userEvent.tab();
    const button = screen.getByRole("button", { name: "Favorites" });
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute("data-popup-open");
  });
});
