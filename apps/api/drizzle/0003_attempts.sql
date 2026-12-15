CREATE TYPE "public"."attempt_status" AS ENUM('in_progress', 'submitted');--> statement-breakpoint
CREATE TYPE "public"."graded_by" AS ENUM('automatic', 'accepted_answer', 'ai', 'parent');--> statement-breakpoint
CREATE TYPE "public"."grading_status" AS ENUM('graded', 'pending');--> statement-breakpoint
CREATE TYPE "public"."question_result" AS ENUM('correct', 'partially_correct', 'incorrect');--> statement-breakpoint
CREATE TABLE "attempt_answers" (
	"attempt_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"answer" jsonb,
	"graded_by" "graded_by" NOT NULL,
	"grading_status" "grading_status" NOT NULL,
	"result" "question_result",
	"points_awarded" double precision,
	"max_points" double precision NOT NULL,
	CONSTRAINT "attempt_answers_attempt_id_question_id_pk" PRIMARY KEY("attempt_id","question_id"),
	CONSTRAINT "attempt_answers_graded_check" CHECK (("attempt_answers"."grading_status" = 'graded') = ("attempt_answers"."points_awarded" is not null))
);
--> statement-breakpoint
CREATE TABLE "attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quiz_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"quiz_version" integer NOT NULL,
	"status" "attempt_status" DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"score" double precision,
	"max_score" double precision,
	"awaiting_marking" boolean DEFAULT false NOT NULL,
	CONSTRAINT "attempts_quizId_profileId_unique" UNIQUE("quiz_id","profile_id"),
	CONSTRAINT "attempts_submitted_check" CHECK (("attempts"."status" = 'submitted') = ("attempts"."submitted_at" is not null and "attempts"."max_score" is not null))
);
--> statement-breakpoint
CREATE TABLE "quiz_versions" (
	"quiz_id" uuid NOT NULL,
	"quiz_version" integer NOT NULL,
	"title" text NOT NULL,
	"duration_minutes" integer,
	"time_limit" time_limit NOT NULL,
	"short_answer_evaluation" "short_answer_evaluation" NOT NULL,
	"descriptive_evaluation" "descriptive_evaluation" NOT NULL,
	"show_question_points" boolean,
	"contexts" jsonb NOT NULL,
	"questions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_versions_quiz_id_quiz_version_pk" PRIMARY KEY("quiz_id","quiz_version")
);
--> statement-breakpoint
ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_profile_id_child_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."child_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_versions" ADD CONSTRAINT "quiz_versions_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempts_profile_id_index" ON "attempts" USING btree ("profile_id");