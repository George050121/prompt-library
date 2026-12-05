"use client";

import {
  Keyboard,
  ListChecks,
  LogOut,
  type LucideIcon,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useShortcuts } from "@/components/shortcuts/shortcuts-provider";
import { useTheme } from "@/hooks/use-theme";
import { authClient } from "@/lib/auth-client";
import { showGetStartedAction } from "@/lib/get-started/actions";
import type { CurrentUser } from "@/lib/session";
import { isThemeChoice, type ThemeChoice } from "@/lib/theme";

const themeOptions: { value: ThemeChoice; label: string; icon: LucideIcon }[] =
  [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

function initials(user: CurrentUser) {
  const source = user.name || user.email;
  return source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function UserMenu({ user }: { user: CurrentUser }) {
  const [signingOut, setSigningOut] = useState(false);
  const [showingGuide, startShowingGuide] = useTransition();
  const router = useRouter();
  const { openShortcuts } = useShortcuts();
  const { theme, setTheme } = useTheme();

  // Brings back the Get started guide (PRO-56), if it was hidden, and goes
  // to All prompts, where it is.
  function showGuide() {
    startShowingGuide(async () => {
      try {
        await showGetStartedAction();
        router.push("/");
      } catch {
        toast.error(
          "Couldn’t show the guide. Check your connection and try again.",
        );
      }
    });
  }

  async function signOut() {
    setSigningOut(true);
    await authClient.signOut();
    // Deliberately a full page load rather than router.push(): it drops everything
    // the client router cached while signed in, so nothing from this user lingers.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/sign-in");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="rounded-full" />}
      >
        <Avatar className="size-8">
          {user.image ? <AvatarImage src={user.image} alt="" /> : null}
          <AvatarFallback>{initials(user)}</AvatarFallback>
        </Avatar>{" "}
        {/* The button's name comes from its content: the initials when
            there's no picture, then this. So it starts with what's on screen
            ("AL Open user menu"), which is what voice control users say. */}
        <span className="sr-only">Open user menu</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="truncate text-sm font-medium text-foreground">
              {user.name ?? user.email}
            </div>
            {user.name ? (
              <div className="truncate text-xs font-normal text-muted-foreground">
                {user.email}
              </div>
            ) : null}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => {
              if (isThemeChoice(value)) setTheme(value);
            }}
          >
            {themeOptions.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value}>
                <Icon />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem closeOnClick render={<Link href="/settings" />}>
          <Settings />
          Settings
        </DropdownMenuLinkItem>
        <DropdownMenuItem onClick={openShortcuts}>
          <Keyboard />
          Keyboard shortcuts
          <DropdownMenuShortcut>?</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={showGuide} disabled={showingGuide}>
          <ListChecks />
          Get started guide
        </DropdownMenuItem>
        <DropdownMenuItem onClick={signOut} disabled={signingOut}>
          <LogOut />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
