import { MenuIcon, PanelLeftIcon } from "lucide-react";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useSidebar } from "@/components/ui/sidebar";

export function CrumbLink({ render, children }: { render: ReactElement; children: ReactNode }) {
  return (
    <BreadcrumbLink render={render} className="block max-w-[10rem] truncate sm:max-w-xs">
      {children}
    </BreadcrumbLink>
  );
}

export function CrumbPage({ children }: { children: ReactNode }) {
  return <BreadcrumbPage className="block max-w-[14rem] truncate sm:max-w-sm">{children}</BreadcrumbPage>;
}

function MenuButton() {
  const { isMobile, toggleSidebar } = useSidebar();
  return (
    <Button
      variant="ghost"
      size={isMobile ? "icon-lg" : "icon-sm"}
      className="-ml-1"
      onClick={toggleSidebar}
      aria-label={isMobile ? "Open the menu" : "Show or hide the menu"}
    >
      {isMobile ? <MenuIcon /> : <PanelLeftIcon />}
    </Button>
  );
}

export function AppHeader({ children }: { children: ReactNode }) {
  const crumbs = Children.toArray(children);
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <MenuButton />
      <Separator orientation="vertical" className="mr-1 data-vertical:h-4 data-vertical:self-center" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, index) => (
            <CrumbSlot key={isValidElement(crumb) ? crumb.key : String(crumb)} last={index === crumbs.length - 1}>
              {crumb}
            </CrumbSlot>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}

function CrumbSlot({ last, children }: { last: boolean; children: ReactNode }) {
  return (
    <>
      <BreadcrumbItem className={last ? "min-w-0" : "hidden min-w-0 sm:inline-flex"}>{children}</BreadcrumbItem>
      {!last && <BreadcrumbSeparator className="hidden sm:block" />}
    </>
  );
}

export function PageTitle({
  title,
  description,
  badge,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight break-words">{title}</h1>
          {badge}
        </div>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">{children}</div>;
}
