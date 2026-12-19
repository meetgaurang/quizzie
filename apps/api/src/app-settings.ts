import type { AppSettings } from "@quizzie/contract";
import { eq } from "drizzle-orm";
import type { Database } from "./db/client.ts";
import { appSettings } from "./db/schema.ts";

async function settingsRow(db: Database) {
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  const [settings] = await db.select().from(appSettings).where(eq(appSettings.id, 1));
  if (!settings) throw new Error("App settings row is missing");
  return settings;
}

export async function getMaxQuestionsPerQuiz(db: Database): Promise<number> {
  return (await settingsRow(db)).maxQuestionsPerQuiz;
}

export async function getAppSettings(db: Database): Promise<AppSettings> {
  const { extractionModel, gradingModel } = await settingsRow(db);
  return { extractionModel, gradingModel };
}

export async function updateAppSettings(db: Database, settings: AppSettings): Promise<AppSettings> {
  await settingsRow(db);
  await db
    .update(appSettings)
    .set({ extractionModel: settings.extractionModel, gradingModel: settings.gradingModel })
    .where(eq(appSettings.id, 1));
  return getAppSettings(db);
}
