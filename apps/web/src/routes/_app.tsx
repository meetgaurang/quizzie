import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { loadAccount, requireSignedIn } from "@/lib/account";
import { signOut } from "@/lib/auth";

export const Route = createFileRoute("/_app")({
  beforeLoad: requireSignedIn,
  loader: async () => {
    const account = await loadAccount();
    if (account.needsDetails) throw redirect({ to: "/details" });
    return account;
  },
  component: AppLayout,
});

const NAV_LINK =
  "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[status=active]:bg-muted data-[status=active]:text-foreground";

function AppLayout() {
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    await router.navigate({ to: "/sign-in" });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <Link to="/quizzes" className="mr-2 font-heading text-lg font-semibold">
            Quizzie
          </Link>
          <nav className="flex gap-1">
            <Link to="/quizzes" className={NAV_LINK}>
              Quizzes
            </Link>
            <Link to="/account" className={NAV_LINK}>
              Account
            </Link>
          </nav>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void handleSignOut()}>
            Sign out
          </Button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
