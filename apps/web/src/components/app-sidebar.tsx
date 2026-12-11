import type { Account } from "@quizzie/contract";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { BookOpenCheckIcon, PlusIcon, Settings2Icon, SparklesIcon, UsersIcon } from "lucide-react";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

const NAV_ITEMS = [
  { title: "Quizzes", to: "/quizzes", icon: BookOpenCheckIcon },
  { title: "Children", to: "/children", icon: UsersIcon },
  { title: "Settings", to: "/settings", icon: Settings2Icon },
] as const;

export function AppSidebar({ account }: { account: Account }) {
  const matchRoute = useMatchRoute();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/quizzes" onClick={closeOnPhone} />}>
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <SparklesIcon className="size-4" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate font-heading font-semibold">Quizzie</span>
                <span className="truncate text-xs text-muted-foreground">Quizzes for your children</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Make a quiz"
                  render={<Link to="/quizzes/new" onClick={closeOnPhone} />}
                  className="h-10 bg-primary text-primary-foreground md:h-8 hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground"
                >
                  <PlusIcon />
                  <span>Make a quiz</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Manage</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => {
                const active =
                  Boolean(matchRoute({ to: item.to, fuzzy: true })) &&
                  !(
                    item.to === "/quizzes" &&
                    (matchRoute({ to: "/quizzes/import" }) || matchRoute({ to: "/quizzes/new" }))
                  );
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      tooltip={item.title}
                      isActive={active}
                      className="h-10 md:h-8"
                      render={<Link to={item.to} onClick={closeOnPhone} />}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser account={account} onNavigate={closeOnPhone} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
