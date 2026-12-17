import { SIDEBAR_COOKIE_NAME } from "@/components/ui/sidebar";

export function sidebarOpenByDefault(): boolean {
  if (typeof document === "undefined") return true;
  return !document.cookie.split("; ").includes(`${SIDEBAR_COOKIE_NAME}=false`);
}

export function rememberSidebarOpen(open: boolean) {
  // biome-ignore lint/suspicious/noDocumentCookie: the sidebar component keeps its state in this cookie
  document.cookie = `${SIDEBAR_COOKIE_NAME}=${open}; path=/; max-age=${60 * 60 * 24 * 7}`;
}
