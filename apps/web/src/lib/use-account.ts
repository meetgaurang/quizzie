import type { Account } from "@quizzie/contract";
import { getRouteApi } from "@tanstack/react-router";

const appRoute = getRouteApi("/_app");

export function useAccount(): Account {
  const account = appRoute.useLoaderData();
  if (!account) throw new Error("useAccount is only for pages inside the signed-in layout");
  return account;
}
