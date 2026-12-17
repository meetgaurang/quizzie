import type { Account } from "@quizzie/contract";
import { useRouter } from "@tanstack/react-router";
import { ChevronsUpDownIcon, LogOutIcon, UserIcon } from "lucide-react";
import { DisplayMenuGroups } from "@/components/display-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { signOut } from "@/lib/auth";

function initials(account: Account): string {
  const letters = [account.firstName, account.lastName].map((part) => part?.trim()[0] ?? "").join("");
  return (letters || account.email?.[0] || "?").toUpperCase();
}

function UserSummary({ account }: { account: Account }) {
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ");
  return (
    <>
      <Avatar className="rounded-lg">
        <AvatarFallback className="rounded-lg">{initials(account)}</AvatarFallback>
      </Avatar>
      <span className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{name || account.email || "Your account"}</span>
        {name && account.email && <span className="truncate text-xs text-muted-foreground">{account.email}</span>}
      </span>
    </>
  );
}

export function NavUser({ account, onNavigate }: { account: Account; onNavigate: () => void }) {
  const { isMobile } = useSidebar();
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    await router.navigate({ to: "/sign-in" });
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}>
            <UserSummary account={account} />
            <ChevronsUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56" side={isMobile ? "top" : "right"} align="end" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <span className="flex items-center gap-2 px-1 py-1.5">
                  <UserSummary account={account} />
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onNavigate();
                void router.navigate({ to: "/account" });
              }}
            >
              <UserIcon />
              Account
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DisplayMenuGroups />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void handleSignOut()}>
              <LogOutIcon />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
