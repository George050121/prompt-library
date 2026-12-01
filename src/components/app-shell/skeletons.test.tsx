import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { SidebarProvider } from "@/components/ui/sidebar";
import { axeViolations } from "@/test/axe";

import { SidebarSectionSkeleton } from "./sidebar-section-skeleton";

// The placeholders shown while a page or the sidebar loads. Each says what's
// loading to screen readers, which needs a role that can carry a label.

describe("loading placeholders", () => {
  it.each([
    ["the prompt list", <LibrarySkeleton key="list" />],
    ["the prompt form", <PromptFormSkeleton key="form" />],
    [
      "a sidebar section",
      <SidebarProvider key="sidebar">
        <SidebarSectionSkeleton title="Folders" addLabel="New folder" />
      </SidebarProvider>,
    ],
  ])("for %s have no accessibility problems", async (_, placeholder) => {
    const { container } = render(placeholder);
    expect(await axeViolations(container)).toEqual([]);
  });
});
