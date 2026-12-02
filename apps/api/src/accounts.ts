import type { Account } from "@quizzie/contract";
import { asc, eq } from "drizzle-orm";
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

export async function listChildProfiles(db: Database, accountId: string): Promise<ChildProfileRow[]> {
  return db
    .select()
    .from(childProfiles)
    .where(eq(childProfiles.accountId, accountId))
    .orderBy(asc(childProfiles.createdAt), asc(childProfiles.name));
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
      descriptiveEvaluationDefault: account.descriptiveEvaluationDefault,
      allowAnswerUpload: account.allowAnswerUpload,
    },
    profiles: profiles.map((profile) => ({ profileId: profile.id, name: profile.name, yearLevel: profile.yearLevel })),
  };
}
