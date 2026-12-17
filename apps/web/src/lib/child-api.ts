import {
  type ChildHome,
  type ChildQuiz,
  childHomeSchema,
  childQuizSchema,
  deviceLinkCheckSchema,
  deviceSignInSchema,
  type StartedAttempt,
  type Submission,
  type SubmittedAttemptResponse,
  startedAttemptSchema,
  submittedAttemptResponseSchema,
} from "@quizzie/contract";
import { z } from "zod";
import { ApiError } from "./api";
import { detectDeviceName } from "./device-name";

const DEVICE_TOKEN_KEY = "quizzie.childDeviceToken";

export class DeviceSignedOutError extends Error {}

export function readDeviceToken(): string | null {
  try {
    return window.localStorage.getItem(DEVICE_TOKEN_KEY);
  } catch {
    return null;
  }
}

function saveDeviceToken(token: string): void {
  try {
    window.localStorage.setItem(DEVICE_TOKEN_KEY, token);
  } catch {}
}

function clearDeviceToken(): void {
  try {
    window.localStorage.removeItem(DEVICE_TOKEN_KEY);
  } catch {}
}

const errorBodySchema = z.object({ error: z.string(), message: z.string() });

async function childFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  const token = readDeviceToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (typeof init.body === "string") headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401) {
    clearDeviceToken();
    throw new DeviceSignedOutError("This device isn't set up for a child");
  }
  if (!response.ok) {
    const body = errorBodySchema.safeParse(await response.json().catch(() => null));
    if (body.success) throw new ApiError(body.data.error, body.data.message);
    throw new ApiError("request_failed", `Request to ${path} failed with ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

export async function checkDeviceLink(token: string): Promise<{ childName: string }> {
  return deviceLinkCheckSchema.parse(
    await childFetch("/child/device-link/check", { method: "POST", body: JSON.stringify({ token }) }),
  );
}

export async function setUpThisDevice(token: string): Promise<void> {
  const body = JSON.stringify({ token, deviceName: await detectDeviceName() });
  const signedIn = deviceSignInSchema.parse(await childFetch("/child/devices", { method: "POST", body }));
  saveDeviceToken(signedIn.deviceToken);
}

export async function signOutThisDevice(): Promise<void> {
  await childFetch("/child/devices/current", { method: "DELETE" });
  clearDeviceToken();
}

export async function getChildHome(): Promise<ChildHome> {
  return childHomeSchema.parse(await childFetch("/child/home"));
}

export async function getChildQuiz(quizId: string): Promise<ChildQuiz> {
  return childQuizSchema.parse(await childFetch(`/child/quizzes/${quizId}`));
}

export async function startQuiz(quizId: string): Promise<StartedAttempt> {
  return startedAttemptSchema.parse(await childFetch(`/child/quizzes/${quizId}/attempt`, { method: "POST" }));
}

export async function submitQuiz(quizId: string, submission: Submission): Promise<SubmittedAttemptResponse> {
  const body = JSON.stringify(submission);
  const response = await childFetch(`/child/quizzes/${quizId}/attempt/submit`, { method: "POST", body });
  return submittedAttemptResponseSchema.parse(response);
}

export async function currentDeviceChild(): Promise<string | null> {
  if (!readDeviceToken()) return null;
  try {
    return (await getChildHome()).childName;
  } catch (error) {
    if (error instanceof DeviceSignedOutError) return null;
    throw error;
  }
}
