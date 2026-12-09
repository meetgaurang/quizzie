import {
  DESCRIPTIVE_EVALUATIONS,
  QUIZ_STATUSES,
  type QuizLevel,
  RESULT_VISIBILITIES,
  SHORT_ANSWER_EVALUATIONS,
  type StoredContext,
  type StoredQuestion,
  TIME_LIMITS,
} from "@quizzie/contract";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const resultVisibility = pgEnum("result_visibility", RESULT_VISIBILITIES);
export const timeLimit = pgEnum("time_limit", TIME_LIMITS);
export const shortAnswerEvaluation = pgEnum("short_answer_evaluation", SHORT_ANSWER_EVALUATIONS);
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
  shortAnswerEvaluationDefault: shortAnswerEvaluation().notNull().default("accepted_answers_only"),
  descriptiveEvaluationDefault: descriptiveEvaluation().notNull().default("ai_auto"),
  allowAnswerUpload: boolean().notNull().default(false),
  showQuestionPoints: boolean().notNull().default(true),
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

export const quizStatus = pgEnum("quiz_status", QUIZ_STATUSES);
export const quizOwnerKind = pgEnum("quiz_owner_kind", ["app", "account"]);
export const aiResponseKind = pgEnum("ai_response_kind", ["extraction", "answer_filling"]);

export const quizzes = pgTable(
  "quizzes",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerKind: quizOwnerKind().notNull(),
    accountId: uuid().references(() => accounts.id, { onDelete: "cascade" }),
    copiedFromQuizId: uuid(),
    copiedFromQuizVersion: integer(),
    title: text().notNull(),
    level: jsonb().$type<QuizLevel>(),
    durationMinutes: integer(),
    timeLimit: timeLimit().notNull(),
    status: quizStatus().notNull().default("draft"),
    quizVersion: integer().notNull().default(1),
    shortAnswerEvaluation: shortAnswerEvaluation().notNull(),
    descriptiveEvaluation: descriptiveEvaluation().notNull(),
    resultVisibility: resultVisibility(),
    allowAnswerUpload: boolean(),
    showQuestionPoints: boolean(),
    contexts: jsonb().$type<StoredContext[]>().notNull(),
    questions: jsonb().$type<StoredQuestion[]>().notNull(),
    ...timestamps,
  },
  (table) => [
    index().on(table.accountId),
    check("quizzes_owner_check", sql`(${table.ownerKind} = 'account') = (${table.accountId} is not null)`),
    check(
      "quizzes_copied_from_check",
      sql`(${table.copiedFromQuizId} is null) = (${table.copiedFromQuizVersion} is null)`,
    ),
  ],
);

export const quizAssignments = pgTable(
  "quiz_assignments",
  {
    quizId: uuid()
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    profileId: uuid()
      .notNull()
      .references(() => childProfiles.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.quizId, table.profileId] }), index().on(table.profileId)],
);

export const aiResponses = pgTable(
  "ai_responses",
  {
    id: uuid().primaryKey().defaultRandom(),
    quizId: uuid()
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    kind: aiResponseKind().notNull(),
    model: text().notNull(),
    response: jsonb().notNull(),
    inputTokens: integer(),
    outputTokens: integer(),
    succeeded: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.quizId)],
);

export const appSettings = pgTable(
  "app_settings",
  {
    id: smallint().primaryKey().default(1),
    maxQuestionsPerQuiz: integer().notNull().default(75),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check("app_settings_single_row", sql`${table.id} = 1`),
    check("app_settings_max_questions", sql`${table.maxQuestionsPerQuiz} between 1 and 100`),
  ],
);

export type AccountRow = typeof accounts.$inferSelect;
export type ChildProfileRow = typeof childProfiles.$inferSelect;
export type QuizRow = typeof quizzes.$inferSelect;
