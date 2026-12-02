import { type MeResponse, meResponseSchema } from "@quizzie/contract";
import { z } from "zod";
import { getAccessToken } from "./auth";

export class UnauthorizedError extends Error {}

async function apiFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  const token = await getAccessToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body) headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401) throw new UnauthorizedError("Sign in to continue");
  if (!response.ok) throw new Error(`Request to ${path} failed with ${response.status}`);
  return response.json();
}

export async function getMe(): Promise<MeResponse> {
  return meResponseSchema.parse(await apiFetch("/me"));
}

const testParentsSchema = z.object({
  parents: z.array(
    z.object({ userId: z.string(), email: z.string(), displayName: z.string(), description: z.string() }),
  ),
});
export type TestParent = z.infer<typeof testParentsSchema>["parents"][number];

export async function listTestParents(): Promise<TestParent[]> {
  return testParentsSchema.parse(await apiFetch("/dev/auth/test-parents")).parents;
}

const devSignInSchema = z.object({ accessToken: z.string().min(1), expiresIn: z.number() });

export async function devSignIn(userId: string): Promise<string> {
  const result = devSignInSchema.parse(
    await apiFetch("/dev/auth/sign-in", { method: "POST", body: JSON.stringify({ userId }) }),
  );
  return result.accessToken;
}
