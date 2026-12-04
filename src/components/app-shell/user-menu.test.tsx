import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { showGetStartedAction } from "@/lib/get-started/actions";
import { setTheme, THEME_STORAGE_KEY } from "@/lib/theme";

import { UserMenu } from "./user-menu";

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: vi.fn() },
}));

vi.mock("@/components/shortcuts/shortcuts-provider", () => ({
  useShortcuts: () => ({ openPalette: vi.fn(), openShortcuts: vi.fn() }),
}));

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

vi.mock("@/lib/get-started/actions", () => ({
  showGetStartedAction: vi.fn(),
}));

const showGuide = vi.mocked(showGetStartedAction);

const user = {
  id: "u1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  image: null,
};

const html = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  delete html.dataset.theme;
  router.push.mockClear();
  showGuide.mockReset();
});

function renderMenu() {
  render(<UserMenu user={user} />);
}

async function openMenu() {
  await userEvent.click(screen.getByRole("button", { name: /Open user menu/ }));
  await screen.findByRole("menu");
}

describe("UserMenu button", () => {
  it("is named starting with the initials on screen, for a user with no picture", () => {
    renderMenu();

    // Voice control users say what they see, such as "click AL".
    expect(
      screen.getByRole("button", { name: "AL Open user menu" }),
    ).toBeInTheDocument();
  });
});

describe("UserMenu theme choice", () => {
  it("starts on System", async () => {
    renderMenu();
    await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "System" })).toBeChecked();
    expect(
      screen.getByRole("menuitemradio", { name: "Dark" }),
    ).not.toBeChecked();
  });

  it("switches to dark and remembers it", async () => {
    renderMenu();
    await openMenu();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    expect(html.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toBeChecked();
  });

  it("shows the saved theme as picked", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    renderMenu();
    await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toBeChecked();
  });
});

describe("UserMenu Get started guide", () => {
  it("shows the guide again and goes to All prompts, where it is", async () => {
    showGuide.mockResolvedValue();
    renderMenu();
    await openMenu();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Get started guide" }),
    );

    expect(showGuide).toHaveBeenCalledOnce();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
  });

  it("says so when it can't", async () => {
    showGuide.mockRejectedValue(new Error("offline"));
    render(
      <>
        <UserMenu user={user} />
        <Toaster />
      </>,
    );
    await openMenu();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Get started guide" }),
    );

    expect(
      await screen.findByText(
        "Couldn’t show the guide. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("Toaster", () => {
  it("shows toasts in the chosen theme", async () => {
    render(<Toaster />);
    act(() => setTheme("dark"));
    act(() => {
      toast("Saved");
    });
    const toaster = await screen.findByText("Saved");
    expect(
      toaster
        .closest("[data-sonner-toaster]")
        ?.getAttribute("data-sonner-theme"),
    ).toBe("dark");
  });
});
