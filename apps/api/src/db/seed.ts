import { AVATAR_COLORS } from "@quizzie/contract";
import { DEV_IDENTITIES } from "../auth/dev-identities.ts";
import { loadConfig } from "../config.ts";
import { createDatabase } from "./client.ts";
import { accounts, childProfiles } from "./schema.ts";

const config = loadConfig();
if (config.appEnv === "production") throw new Error("The development seed must not run in production");

const { db, pool } = createDatabase(config.databaseUrl);
try {
  for (const identity of DEV_IDENTITIES) {
    if (!identity.seed) continue;
    const { children, ...details } = identity.seed;
    await db.transaction(async (tx) => {
      const [account] = await tx
        .insert(accounts)
        .values({
          authUserId: identity.userId,
          ...details,
          city: "Sydney",
          country: "AU",
          timeZone: "Australia/Sydney",
        })
        .onConflictDoNothing({ target: accounts.authUserId })
        .returning();
      if (!account) {
        console.log(`Skipped ${identity.displayName}: account already exists`);
        return;
      }
      if (children.length > 0) {
        await tx
          .insert(childProfiles)
          .values(
            children.map((child, index) => ({ accountId: account.id, ...child, avatarColor: AVATAR_COLORS[index] })),
          );
      }
      console.log(`Seeded ${identity.displayName} with ${children.length} child profile(s)`);
    });
  }
} finally {
  await pool.end();
}
