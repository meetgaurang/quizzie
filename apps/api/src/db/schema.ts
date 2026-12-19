import {
  type AiGrade,
  type Answer,
  ATTEMPT_STATUSES,
  AVATAR_COLORS,
  DESCRIPTIVE_EVALUATIONS,
  EXTRACTION_JOB_STATUSES,
  GRADED_BY,
  GRADING_STATUSES,
  type MarkInput,
  QUESTION_RESULTS,
  QUIZ_STATUSES,
  type QuizLevel,
  RESULT_VISIBILITIES,
  SHORT_ANSWER_EVALUATIONS,
  type StoredContext,
  type StoredQuestion,
  TIME_LIMITS,
  UNKNOWN_DEVICE_NAME,
  type UploadedFile,
} from "@quizzie/contract";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { AI_CALL_KINDS, AI_CALL_ORIGINS, AI_CALL_STATUSES } from "../ai/call-record.ts";

export const resultVisibility = pgEnum("result_visibility", RESULT_VISIBILITIES);
export const avatarColor = pgEnum("avatar_color", AVATAR_COLORS);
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
  resultVisibility: resultVisibility().notNull().default("score_results_and_answers"),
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
    avatarColor: avatarColor().notNull().default("sky"),
    deviceLinkVersion: integer().notNull().default(1),
    ...timestamps,
  },
  (table) => [index().on(table.accountId)],
);

export const childDevices = pgTable(
  "child_devices",
  {
    id: uuid().primaryKey().defaultRandom(),
    profileId: uuid()
      .notNull()
      .references(() => childProfiles.id, { onDelete: "cascade" }),
    tokenHash: text().notNull().unique(),
    name: text().notNull().default(UNKNOWN_DEVICE_NAME),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.profileId)],
);

export const quizStatus = pgEnum("quiz_status", QUIZ_STATUSES);
export const quizOwnerKind = pgEnum("quiz_owner_kind", ["app", "account"]);
export const aiCallOrigin = pgEnum("ai_call_origin", AI_CALL_ORIGINS);
export const aiCallKind = pgEnum("ai_call_kind", AI_CALL_KINDS);
export const aiCallStatus = pgEnum("ai_call_status", AI_CALL_STATUSES);
export const extractionJobStatus = pgEnum("extraction_job_status", EXTRACTION_JOB_STATUSES);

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

export const quizVersions = pgTable(
  "quiz_versions",
  {
    quizId: uuid()
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    quizVersion: integer().notNull(),
    title: text().notNull(),
    durationMinutes: integer(),
    timeLimit: timeLimit().notNull(),
    shortAnswerEvaluation: shortAnswerEvaluation().notNull(),
    descriptiveEvaluation: descriptiveEvaluation().notNull(),
    showQuestionPoints: boolean(),
    contexts: jsonb().$type<StoredContext[]>().notNull(),
    questions: jsonb().$type<StoredQuestion[]>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.quizId, table.quizVersion] })],
);

export const attemptStatus = pgEnum("attempt_status", ATTEMPT_STATUSES);
export const gradedBy = pgEnum("graded_by", GRADED_BY);
export const gradingStatus = pgEnum("grading_status", GRADING_STATUSES);
export const questionResult = pgEnum("question_result", QUESTION_RESULTS);

export const attempts = pgTable(
  "attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    quizId: uuid()
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    profileId: uuid()
      .notNull()
      .references(() => childProfiles.id, { onDelete: "cascade" }),
    quizVersion: integer().notNull(),
    attemptNumber: integer().notNull().default(1),
    status: attemptStatus().notNull().default("in_progress"),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp({ withTimezone: true }),
    score: doublePrecision(),
    maxScore: doublePrecision(),
    awaitingMarking: boolean().notNull().default(false),
    aiMarking: boolean().notNull().default(false),
  },
  (table) => [
    unique().on(table.quizId, table.profileId, table.attemptNumber),
    uniqueIndex("attempts_one_in_progress")
      .on(table.quizId, table.profileId)
      .where(sql`${table.status} = 'in_progress'`),
    index().on(table.profileId),
    check(
      "attempts_submitted_check",
      sql`(${table.status} = 'submitted') = (${table.submittedAt} is not null and ${table.maxScore} is not null)`,
    ),
  ],
);

export const attemptAnswers = pgTable(
  "attempt_answers",
  {
    attemptId: uuid()
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    questionId: text().notNull(),
    answer: jsonb().$type<Answer | null>(),
    gradedBy: gradedBy().notNull(),
    gradingStatus: gradingStatus().notNull(),
    result: questionResult(),
    pointsAwarded: doublePrecision(),
    maxPoints: doublePrecision().notNull(),
    parentMark: jsonb().$type<MarkInput | null>(),
    aiGrade: jsonb().$type<AiGrade | null>(),
  },
  (table) => [
    primaryKey({ columns: [table.attemptId, table.questionId] }),
    check(
      "attempt_answers_graded_check",
      sql`(${table.gradingStatus} = 'graded') = (${table.pointsAwarded} is not null)`,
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
    attemptsAllowed: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.quizId, table.profileId] }), index().on(table.profileId)],
);

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    runId: uuid().notNull(),
    attempt: smallint().notNull().default(1),
    origin: aiCallOrigin().notNull(),
    kind: aiCallKind().notNull(),
    accountId: uuid().references(() => accounts.id, { onDelete: "cascade" }),
    quizId: uuid().references(() => quizzes.id, { onDelete: "set null" }),
    provider: text(),
    model: text(),
    promptVersion: text(),
    status: aiCallStatus().notNull(),
    problems: jsonb().$type<string[]>().notNull().default([]),
    error: text(),
    response: jsonb(),
    replyText: text(),
    inputTokens: integer(),
    cachedInputTokens: integer(),
    outputTokens: integer(),
    costUsd: doublePrecision(),
    durationMs: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.quizId),
    index().on(table.accountId),
    index().on(table.runId),
    index().on(table.createdAt),
  ],
);

export const extractionJobs = pgTable(
  "extraction_jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    status: extractionJobStatus().notNull().default("queued"),
    model: text().notNull(),
    files: jsonb().$type<UploadedFile[]>().notNull(),
    runId: uuid(),
    quizId: uuid().references(() => quizzes.id, { onDelete: "set null" }),
    reason: text(),
    problems: jsonb().$type<string[]>().notNull().default([]),
    notes: jsonb().$type<string[]>().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index().on(table.accountId), index().on(table.quizId), index().on(table.status)],
);

export const appSettings = pgTable(
  "app_settings",
  {
    id: smallint().primaryKey().default(1),
    maxQuestionsPerQuiz: integer().notNull().default(75),
    extractionModel: text(),
    gradingModel: text(),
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
export type ChildDeviceRow = typeof childDevices.$inferSelect;
export type QuizVersionRow = typeof quizVersions.$inferSelect;
export type AttemptRow = typeof attempts.$inferSelect;
export type AttemptAnswerRow = typeof attemptAnswers.$inferSelect;

export type AiCallRow = typeof aiCalls.$inferSelect;
export type NewAiCall = typeof aiCalls.$inferInsert;
export type ExtractionJobRow = typeof extractionJobs.$inferSelect;
