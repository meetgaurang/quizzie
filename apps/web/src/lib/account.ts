import { redirect } from "@tanstack/react-router";
import { getMe, UnauthorizedError } from "./api";
import { getAccessToken, signOut } from "./auth";

export async function requireSignedIn(): Promise<void> {
  if (!(await getAccessToken())) throw redirect({ to: "/sign-in" });
}

export async function loadAccount() {
  try {
    return (await getMe()).account;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await signOut({ everywhere: false });
      throw redirect({ to: "/sign-in" });
    }
    throw error;
  }
}
