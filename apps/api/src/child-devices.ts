import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { ChildDevice, ChildQuizSummary } from "@quizzie/contract";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "./db/client.ts";
import { type ChildProfileRow, childDevices, childProfiles, quizAssignments, quizzes } from "./db/schema.ts";

const LINK_PATTERN = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function linkSignature(secret: string, profileId: string, version: number): string {
  return createHmac("sha256", secret).update(`device-link:${profileId}:${version}`).digest("base64url");
}

function uuidFromBase64url(text: string): string | null {
  const hex = Buffer.from(text, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function deviceLink(secret: string, profile: ChildProfileRow): string {
  const id = Buffer.from(profile.id.replaceAll("-", ""), "hex").toString("base64url");
  return `${id}.${linkSignature(secret, profile.id, profile.deviceLinkVersion)}`;
}

export async function findOwnProfile(
  db: Database,
  accountId: string,
  profileId: string,
): Promise<ChildProfileRow | null> {
  const [profile] = await db
    .select()
    .from(childProfiles)
    .where(and(eq(childProfiles.id, profileId), eq(childProfiles.accountId, accountId)));
  return profile ?? null;
}

export async function resetDeviceLink(db: Database, profileId: string): Promise<ChildProfileRow> {
  const [profile] = await db
    .update(childProfiles)
    .set({ deviceLinkVersion: sql`${childProfiles.deviceLinkVersion} + 1` })
    .where(eq(childProfiles.id, profileId))
    .returning();
  if (!profile) throw new Error(`Child profile ${profileId} disappeared while resetting its link`);
  return profile;
}

export async function findLinkChild(db: Database, secret: string, token: string): Promise<ChildProfileRow | null> {
  const parts = LINK_PATTERN.exec(token);
  const profileId = parts?.[1] ? uuidFromBase64url(parts[1]) : null;
  if (!parts?.[2] || !profileId) return null;
  const [profile] = await db.select().from(childProfiles).where(eq(childProfiles.id, profileId));
  if (!profile) return null;
  const expected = Buffer.from(linkSignature(secret, profile.id, profile.deviceLinkVersion));
  const given = Buffer.from(parts[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) ? profile : null;
}

export async function setUpDevice(
  db: Database,
  profileId: string,
  name: string,
  replacing: string | null,
): Promise<string> {
  const deviceToken = newToken();
  await db.transaction(async (tx) => {
    if (replacing) await tx.delete(childDevices).where(eq(childDevices.tokenHash, hashToken(replacing)));
    await tx.insert(childDevices).values({ profileId, name, tokenHash: hashToken(deviceToken) });
  });
  return deviceToken;
}

export async function findDeviceChild(db: Database, deviceToken: string): Promise<ChildProfileRow | null> {
  const [found] = await db
    .update(childDevices)
    .set({ lastUsedAt: new Date() })
    .where(eq(childDevices.tokenHash, hashToken(deviceToken)))
    .returning({ profileId: childDevices.profileId });
  if (!found) return null;
  const [profile] = await db.select().from(childProfiles).where(eq(childProfiles.id, found.profileId));
  return profile ?? null;
}

export async function listDevices(db: Database, profileId: string): Promise<ChildDevice[]> {
  const rows = await db
    .select()
    .from(childDevices)
    .where(eq(childDevices.profileId, profileId))
    .orderBy(desc(childDevices.lastUsedAt));
  return rows.map((row) => ({
    deviceId: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
  }));
}

export async function renameDevice(db: Database, profileId: string, deviceId: string, name: string): Promise<boolean> {
  const renamed = await db
    .update(childDevices)
    .set({ name })
    .where(and(eq(childDevices.id, deviceId), eq(childDevices.profileId, profileId)))
    .returning({ id: childDevices.id });
  return renamed.length > 0;
}

export async function signOutDevice(db: Database, profileId: string, deviceId: string): Promise<boolean> {
  const removed = await db
    .delete(childDevices)
    .where(and(eq(childDevices.id, deviceId), eq(childDevices.profileId, profileId)))
    .returning({ id: childDevices.id });
  return removed.length > 0;
}

export async function forgetDevice(db: Database, deviceToken: string): Promise<void> {
  await db.delete(childDevices).where(eq(childDevices.tokenHash, hashToken(deviceToken)));
}

export async function listChildQuizzes(db: Database, profileId: string): Promise<ChildQuizSummary[]> {
  const rows = await db
    .select({
      quizId: quizzes.id,
      title: quizzes.title,
      questions: quizzes.questions,
      durationMinutes: quizzes.durationMinutes,
    })
    .from(quizAssignments)
    .innerJoin(quizzes, eq(quizzes.id, quizAssignments.quizId))
    .where(and(eq(quizAssignments.profileId, profileId), eq(quizzes.status, "published")))
    .orderBy(asc(quizAssignments.createdAt));
  return rows.map((row) => ({
    quizId: row.quizId,
    title: row.title,
    questionCount: row.questions.length,
    durationMinutes: row.durationMinutes,
  }));
}
