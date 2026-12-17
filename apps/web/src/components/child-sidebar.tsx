import type { AvatarColor, ChildHome } from "@quizzie/contract";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { ChevronsUpDownIcon, CircleCheckIcon, ListTodoIcon, LogOutIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";
import { ChildAvatar } from "@/components/child-avatar";
import { DisplayMenuGroups } from "@/components/display-menu";
import { SignOutDeviceDialog } from "@/components/sign-out-device-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { splitQuizzes } from "@/lib/child-quizzes";

export function ChildSidebar({ home }: { home: ChildHome }) {
  const matchRoute = useMatchRoute();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false);
  };
  const { toDo, done } = splitQuizzes(home.quizzes);
  const links = [
    { title: "To do", to: "/child", icon: ListTodoIcon, count: toDo.length },
    { title: "Done", to: "/child/done", icon: CircleCheckIcon, count: done.length },
  ] as const;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/child" onClick={closeOnPhone} />}>
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <SparklesIcon className="size-4" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate font-heading font-semibold">Quizzie</span>
                <span className="truncate text-xs text-muted-foreground">Your quizzes</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {links.map((link) => (
                <SidebarMenuItem key={link.to}>
                  <SidebarMenuButton
                    tooltip={link.title}
                    isActive={Boolean(matchRoute({ to: link.to }))}
                    className="h-10 md:h-8"
                    render={<Link to={link.to} onClick={closeOnPhone} />}
                  >
                    <link.icon />
                    <span>{link.title}</span>
                  </SidebarMenuButton>
                  <SidebarMenuBadge className="top-2.5 md:top-1.5">{link.count}</SidebarMenuBadge>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <ChildMenu childName={home.childName} avatarColor={home.avatarColor} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function ChildSummary({ childName, avatarColor }: { childName: string; avatarColor: AvatarColor }) {
  return (
    <>
      <ChildAvatar name={childName} color={avatarColor} />
      <span className="truncate text-left text-sm font-medium">{childName}</span>
    </>
  );
}

function ChildMenu({ childName, avatarColor }: { childName: string; avatarColor: AvatarColor }) {
  const { isMobile } = useSidebar();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}>
            <ChildSummary childName={childName} avatarColor={avatarColor} />
            <ChevronsUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56" side={isMobile ? "top" : "right"} align="end" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <span className="flex items-center gap-2 px-1 py-1.5">
                  <ChildSummary childName={childName} avatarColor={avatarColor} />
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DisplayMenuGroups />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setSigningOut(true)}>
              <LogOutIcon />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <SignOutDeviceDialog childName={childName} open={signingOut} onOpenChange={setSigningOut} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
