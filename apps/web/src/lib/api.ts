import {
  type AccountDetailsInput,
  type AccountSettings,
  type ChildProfileInput,
  type MeResponse,
  meResponseSchema,
} from "@quizzie/contract";
import { z } from "zod";
import { getAccessToken } from "./auth";

export class UnauthorizedError extends Error {}

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const errorBodySchema = z.object({ error: z.string(), message: z.string() });

async function apiFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  const token = await getAccessToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body) headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401) throw new UnauthorizedError("Sign in to continue");
  if (!response.ok) {
    const body = errorBodySchema.safeParse(await response.json().catch(() => null));
    if (body.success) throw new ApiError(body.data.error, body.data.message);
    throw new ApiError("request_failed", `Request to ${path} failed with ${response.status}`);
  }
  return response.json();
}

async function sendForAccount(method: string, path: string, body?: object): Promise<MeResponse> {
  const init: RequestInit = { method, ...(body ? { body: JSON.stringify(body) } : {}) };
  return meResponseSchema.parse(await apiFetch(path, init));
}

export async function getMe(): Promise<MeResponse> {
  return meResponseSchema.parse(await apiFetch("/me"));
}

export function saveDetails(details: AccountDetailsInput): Promise<MeResponse> {
  return sendForAccount("PUT", "/me/details", details);
}

export function saveSettings(settings: AccountSettings): Promise<MeResponse> {
  return sendForAccount("PUT", "/me/settings", settings);
}

export function addProfile(profile: ChildProfileInput): Promise<MeResponse> {
  return sendForAccount("POST", "/profiles", profile);
}

export function updateProfile(profileId: string, profile: ChildProfileInput): Promise<MeResponse> {
  return sendForAccount("PUT", `/profiles/${encodeURIComponent(profileId)}`, profile);
}

export function removeProfile(profileId: string): Promise<MeResponse> {
  return sendForAccount("DELETE", `/profiles/${encodeURIComponent(profileId)}`);
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something went wrong. Check your connection and try again.";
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
