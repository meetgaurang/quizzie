import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadConfig } from "../config.ts";
import { createDatabase } from "./client.ts";

export const migrationsFolder = join(import.meta.dirname, "..", "..", "drizzle");

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDatabase(databaseUrl);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  await runMigrations(loadConfig().databaseUrl);
  console.log("Migrations applied");
}
