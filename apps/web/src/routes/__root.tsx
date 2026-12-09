import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TEXT_SIZE_BOOT_SCRIPT } from "@/lib/text-size";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Quizzie" },
    ],
    links: [{ rel: "stylesheet", href: styles }],
    scripts: [{ children: THEME_BOOT_SCRIPT }, { children: TEXT_SIZE_BOOT_SCRIPT }],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-3 px-4">
      <h1 className="font-heading text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">There's nothing at this address.</p>
      <Link to="/" className="text-sm font-medium underline underline-offset-4">
        Go to Quizzie
      </Link>
    </main>
  );
}
