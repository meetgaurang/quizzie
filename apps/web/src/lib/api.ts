import {
  type AccountDetailsInput,
  type AccountSettings,
  type AiModel,
  type AnswerFreeView,
  type AppSettings,
  aiModelsResponseSchema,
  answerFreeViewSchema,
  appSettingsResponseSchema,
  type ChildDevice,
  type ChildProfileInput,
  childDevicesResponseSchema,
  childResultsResponseSchema,
  deviceLinkSchema,
  type ExtractionJob,
  extractionJobResponseSchema,
  type MarkInput,
  type MeResponse,
  meResponseSchema,
  type ParentAttempt,
  type ParentQuiz,
  type ProfileQuiz,
  type ProfileRemoval,
  parentQuizResponseSchema,
  profileQuizzesResponseSchema,
  profileRemovalSchema,
  type QuestionAnswerInput,
  type QuestionPointsInput,
  type QuizDetailsInput,
  type QuizMaking,
  type QuizSettings,
  type QuizSummary,
  quizListResponseSchema,
  quizMakingSchema,
} from "@quizzie/contract";
import { z } from "zod";
import { getAccessToken } from "./auth";

export class UnauthorizedError extends Error {}

export class ApiError extends Error {
  readonly code: string;
  readonly problems: string[];

  constructor(code: string, message: string, problems: string[] = []) {
    super(message);
    this.code = code;
    this.problems = problems;
  }
}

const errorBodySchema = z.object({ error: z.string(), message: z.string(), problems: z.array(z.string()).optional() });

async function apiFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  const token = await getAccessToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (typeof init.body === "string") headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401) throw new UnauthorizedError("Sign in to continue");
  if (!response.ok) {
    const body = errorBodySchema.safeParse(await response.json().catch(() => null));
    if (body.success) throw new ApiError(body.data.error, body.data.message, body.data.problems);
    throw new ApiError("request_failed", `Request to ${path} failed with ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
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

const profilePath = (profileId: string) => `/profiles/${encodeURIComponent(profileId)}`;

export async function getDeviceLink(profileId: string): Promise<string> {
  return deviceLinkSchema.parse(await apiFetch(`${profilePath(profileId)}/device-link`)).token;
}

export async function resetDeviceLink(profileId: string): Promise<string> {
  const path = `${profilePath(profileId)}/device-link/reset`;
  return deviceLinkSchema.parse(await apiFetch(path, { method: "POST" })).token;
}

export async function getProfileQuizzes(profileId: string): Promise<ProfileQuiz[]> {
  return profileQuizzesResponseSchema.parse(await apiFetch(`${profilePath(profileId)}/quizzes`)).quizzes;
}

export async function getProfileRemoval(profileId: string): Promise<ProfileRemoval> {
  return profileRemovalSchema.parse(await apiFetch(`${profilePath(profileId)}/removal`));
}

export async function listDevices(profileId: string): Promise<ChildDevice[]> {
  return childDevicesResponseSchema.parse(await apiFetch(`${profilePath(profileId)}/devices`)).devices;
}

export async function renameDevice(profileId: string, deviceId: string, name: string): Promise<ChildDevice[]> {
  const path = `${profilePath(profileId)}/devices/${encodeURIComponent(deviceId)}`;
  const init = { method: "PATCH", body: JSON.stringify({ name }) };
  return childDevicesResponseSchema.parse(await apiFetch(path, init)).devices;
}

export async function signOutDevice(profileId: string, deviceId: string): Promise<ChildDevice[]> {
  const path = `${profilePath(profileId)}/devices/${encodeURIComponent(deviceId)}`;
  return childDevicesResponseSchema.parse(await apiFetch(path, { method: "DELETE" })).devices;
}

async function sendForQuiz(method: string, path: string, body?: unknown): Promise<ParentQuiz> {
  const init: RequestInit = { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) };
  return parentQuizResponseSchema.parse(await apiFetch(path, init)).quiz;
}

const quizPath = (quizId: string) => `/quizzes/${encodeURIComponent(quizId)}`;

export async function listQuizzes(): Promise<QuizSummary[]> {
  return quizListResponseSchema.parse(await apiFetch("/quizzes")).quizzes;
}

export function importQuiz(extraction: unknown): Promise<ParentQuiz> {
  return sendForQuiz("POST", "/quizzes/import", extraction);
}

export async function getQuizMaking(): Promise<QuizMaking> {
  return quizMakingSchema.parse(await apiFetch("/quiz-making"));
}

export async function startExtraction(files: File[], model: string | null): Promise<ExtractionJob> {
  const form = new FormData();
  if (model) form.append("model", model);
  for (const file of files) form.append("files", file, file.name);
  return extractionJobResponseSchema.parse(await apiFetch("/extraction-jobs", { method: "POST", body: form })).job;
}

export async function getExtractionJob(jobId: string): Promise<ExtractionJob> {
  return extractionJobResponseSchema.parse(await apiFetch(`/extraction-jobs/${encodeURIComponent(jobId)}`)).job;
}

export async function listAiModels(): Promise<AiModel[]> {
  return aiModelsResponseSchema.parse(await apiFetch("/ai/models")).models;
}

export async function getAppSettings(): Promise<AppSettings> {
  return appSettingsResponseSchema.parse(await apiFetch("/app-settings")).settings;
}

export async function saveAppSettings(settings: AppSettings): Promise<AppSettings> {
  return appSettingsResponseSchema.parse(
    await apiFetch("/app-settings", { method: "PUT", body: JSON.stringify(settings) }),
  ).settings;
}

export async function getQuiz(quizId: string): Promise<ParentQuiz> {
  return parentQuizResponseSchema.parse(await apiFetch(quizPath(quizId))).quiz;
}

export async function getQuizPreview(quizId: string): Promise<AnswerFreeView> {
  return answerFreeViewSchema.parse(await apiFetch(`${quizPath(quizId)}/preview`));
}

export function saveQuizDetails(quizId: string, details: QuizDetailsInput): Promise<ParentQuiz> {
  return sendForQuiz("PUT", `${quizPath(quizId)}/details`, details);
}

export function saveQuizSettings(quizId: string, settings: QuizSettings): Promise<ParentQuiz> {
  return sendForQuiz("PUT", `${quizPath(quizId)}/settings`, settings);
}

export function saveQuestionPoints(quizId: string, questionId: string, input: QuestionPointsInput) {
  return sendForQuiz("PUT", `${quizPath(quizId)}/questions/${encodeURIComponent(questionId)}/points`, input);
}

export function saveQuestionAnswer(quizId: string, questionId: string, input: QuestionAnswerInput) {
  return sendForQuiz("PUT", `${quizPath(quizId)}/questions/${encodeURIComponent(questionId)}/answer`, input);
}

export function publishQuiz(quizId: string): Promise<ParentQuiz> {
  return sendForQuiz("POST", `${quizPath(quizId)}/publish`);
}

const childPath = (quizId: string, profileId: string) =>
  `${quizPath(quizId)}/children/${encodeURIComponent(profileId)}`;

export function assignQuiz(quizId: string, profileId: string): Promise<ParentQuiz> {
  return sendForQuiz("PUT", childPath(quizId, profileId));
}

export function unassignQuiz(quizId: string, profileId: string): Promise<ParentQuiz> {
  return sendForQuiz("DELETE", childPath(quizId, profileId));
}

export function reassignQuiz(quizId: string, profileId: string): Promise<ParentQuiz> {
  return sendForQuiz("POST", `${childPath(quizId, profileId)}/reassign`);
}

export function cancelReassign(quizId: string, profileId: string): Promise<ParentQuiz> {
  return sendForQuiz("DELETE", `${childPath(quizId, profileId)}/reassign`);
}

export async function getChildResults(quizId: string, profileId: string): Promise<ParentAttempt[]> {
  return childResultsResponseSchema.parse(await apiFetch(`${childPath(quizId, profileId)}/attempts`)).attempts;
}

export async function saveMark(
  quizId: string,
  attemptId: string,
  questionId: string,
  mark: MarkInput,
): Promise<ParentAttempt[]> {
  const path = `${quizPath(quizId)}/attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(questionId)}/mark`;
  return childResultsResponseSchema.parse(await apiFetch(path, { method: "PUT", body: JSON.stringify(mark) })).attempts;
}

export async function deleteQuiz(quizId: string): Promise<void> {
  await apiFetch(quizPath(quizId), { method: "DELETE" });
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof UnauthorizedError) return "Your sign-in has expired. Sign in again, then try once more.";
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
