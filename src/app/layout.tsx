import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { ThemeSync } from "@/components/theme/theme-sync";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { themeScript } from "@/lib/theme";

import "./globals.css";

// globals.css maps Tailwind's `font-sans` to `--font-sans`, so Geist must set that variable.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Prompt Library",
    template: "%s · Prompt Library",
  },
  description: "Save, organize and optimize your prompts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The inline script sets <html>'s data-theme before the first paint, so
    // React is told not to mind that it differs from what the server sent.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeSync />
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
      </body>
    </html>
  );
}
