import { DESCRIPTIVE_EVALUATIONS, RESULT_VISIBILITIES } from "@quizzie/contract";
import { boolean, index, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const resultVisibility = pgEnum("result_visibility", RESULT_VISIBILITIES);
export const descriptiveEvaluation = pgEnum("descriptive_evaluation", DESCRIPTIVE_EVALUATIONS);

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const accounts = pgTable("accounts", {
  id: uuid().primaryKey().defaultRandom(),
  authUserId: text().notNull().unique(),
  firstName: text(),
  lastName: text(),
  city: text(),
  country: text(),
  timeZone: text(),
  isAppOwner: boolean().notNull().default(false),
  resultVisibility: resultVisibility().notNull().default("score_and_results"),
  descriptiveEvaluationDefault: descriptiveEvaluation().notNull().default("ai_auto"),
  allowAnswerUpload: boolean().notNull().default(false),
  ...timestamps,
});

export const childProfiles = pgTable(
  "child_profiles",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text().notNull(),
    birthYear: smallint().notNull(),
    ...timestamps,
  },
  (table) => [index().on(table.accountId)],
);

export type AccountRow = typeof accounts.$inferSelect;
export type ChildProfileRow = typeof childProfiles.$inferSelect;
