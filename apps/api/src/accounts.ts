import {
  type Account,
  type AccountDetailsInput,
  type AccountSettings,
  AVATAR_COLORS,
  type AvatarColor,
  type ChildProfileInput,
  MAX_CHILD_PROFILES,
} from "@quizzie/contract";
import { and, asc, eq } from "drizzle-orm";
import type { Identity } from "./auth/verify.ts";
import type { Database } from "./db/client.ts";
import { type AccountRow, accounts, type ChildProfileRow, childProfiles } from "./db/schema.ts";

export async function findOrCreateAccount(db: Database, identity: Identity): Promise<AccountRow> {
  const [created] = await db
    .insert(accounts)
    .values({ authUserId: identity.authUserId })
    .onConflictDoNothing({ target: accounts.authUserId })
    .returning();
  if (created) return created;
  const [existing] = await db.select().from(accounts).where(eq(accounts.authUserId, identity.authUserId));
  if (!existing) throw new Error(`Account for ${identity.authUserId} disappeared`);
  return existing;
}

export async function getAccount(db: Database, accountId: string): Promise<AccountRow> {
  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  if (!account) throw new Error(`Account ${accountId} disappeared`);
  return account;
}

export async function listChildProfiles(db: Database, accountId: string): Promise<ChildProfileRow[]> {
  return db
    .select()
    .from(childProfiles)
    .where(eq(childProfiles.accountId, accountId))
    .orderBy(asc(childProfiles.createdAt), asc(childProfiles.name));
}

export async function updateAccountDetails(db: Database, accountId: string, details: AccountDetailsInput) {
  await db.update(accounts).set(details).where(eq(accounts.id, accountId));
}

export async function updateAccountSettings(db: Database, accountId: string, settings: AccountSettings) {
  await db.update(accounts).set(settings).where(eq(accounts.id, accountId));
}

export function nextAvatarColor(used: AvatarColor[]): AvatarColor {
  return (
    AVATAR_COLORS.find((color) => !used.includes(color)) ?? AVATAR_COLORS[used.length % AVATAR_COLORS.length] ?? "sky"
  );
}

export async function addChildProfile(
  db: Database,
  accountId: string,
  profile: ChildProfileInput,
): Promise<"added" | "limit_reached"> {
  return db.transaction(async (tx) => {
    await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId)).for("update");
    if ((await tx.$count(childProfiles, eq(childProfiles.accountId, accountId))) >= MAX_CHILD_PROFILES) {
      return "limit_reached";
    }
    const siblings = await tx
      .select({ avatarColor: childProfiles.avatarColor })
      .from(childProfiles)
      .where(eq(childProfiles.accountId, accountId));
    const avatarColor = nextAvatarColor(siblings.map((sibling) => sibling.avatarColor));
    await tx.insert(childProfiles).values({ accountId, ...profile, avatarColor });
    return "added";
  });
}

function ownProfile(accountId: string, profileId: string) {
  return and(eq(childProfiles.id, profileId), eq(childProfiles.accountId, accountId));
}

export async function updateChildProfile(
  db: Database,
  accountId: string,
  profileId: string,
  profile: ChildProfileInput,
): Promise<boolean> {
  const updated = await db
    .update(childProfiles)
    .set(profile)
    .where(ownProfile(accountId, profileId))
    .returning({ id: childProfiles.id });
  return updated.length > 0;
}

export async function removeChildProfile(db: Database, accountId: string, profileId: string): Promise<boolean> {
  const removed = await db
    .delete(childProfiles)
    .where(ownProfile(accountId, profileId))
    .returning({ id: childProfiles.id });
  return removed.length > 0;
}

export function toAccountView(account: AccountRow, profiles: ChildProfileRow[], email: string | null): Account {
  return {
    accountId: account.id,
    email,
    firstName: account.firstName,
    lastName: account.lastName,
    city: account.city,
    country: account.country,
    timeZone: account.timeZone,
    isAppOwner: account.isAppOwner,
    needsDetails: account.firstName === null || account.country === null || account.timeZone === null,
    settings: {
      resultVisibility: account.resultVisibility,
      shortAnswerEvaluationDefault: account.shortAnswerEvaluationDefault,
      descriptiveEvaluationDefault: account.descriptiveEvaluationDefault,
      allowAnswerUpload: account.allowAnswerUpload,
      showQuestionPoints: account.showQuestionPoints,
    },
    profiles: profiles.map((profile) => ({
      profileId: profile.id,
      name: profile.name,
      birthYear: profile.birthYear,
      avatarColor: profile.avatarColor,
    })),
  };
}
