import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadAccount, requireSignedIn } from "@/lib/account";
import { sidebarOpenByDefault } from "@/lib/sidebar-state";

export const Route = createFileRoute("/_app")({
  beforeLoad: requireSignedIn,
  loader: async () => {
    const account = await loadAccount();
    if (account.needsDetails) throw redirect({ to: "/details" });
    return account;
  },
  component: AppLayout,
});

function AppLayout() {
  const account = Route.useLoaderData();
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={sidebarOpenByDefault()}>
        <AppSidebar account={account} />
        <SidebarInset>
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
