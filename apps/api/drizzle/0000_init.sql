CREATE TYPE "public"."ai_call_kind" AS ENUM('extraction', 'answer_filling');--> statement-breakpoint
CREATE TYPE "public"."ai_call_origin" AS ENUM('import', 'comparison', 'upload');--> statement-breakpoint
CREATE TYPE "public"."ai_call_status" AS ENUM('succeeded', 'invalid', 'failed');--> statement-breakpoint
CREATE TYPE "public"."descriptive_evaluation" AS ENUM('ai_auto', 'ai_suggest', 'manual');--> statement-breakpoint
CREATE TYPE "public"."extraction_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."quiz_owner_kind" AS ENUM('app', 'account');--> statement-breakpoint
CREATE TYPE "public"."quiz_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TYPE "public"."result_visibility" AS ENUM('score_only', 'score_and_results', 'score_results_and_answers');--> statement-breakpoint
CREATE TYPE "public"."short_answer_evaluation" AS ENUM('accepted_answers_only', 'accepted_answers_then_ai');--> statement-breakpoint
CREATE TYPE "public"."time_limit" AS ENUM('none', 'not_enforced', 'enforced');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"city" text,
	"country" text,
	"time_zone" text,
	"is_app_owner" boolean DEFAULT false NOT NULL,
	"result_visibility" "result_visibility" DEFAULT 'score_and_results' NOT NULL,
	"short_answer_evaluation_default" "short_answer_evaluation" DEFAULT 'accepted_answers_only' NOT NULL,
	"descriptive_evaluation_default" "descriptive_evaluation" DEFAULT 'ai_auto' NOT NULL,
	"allow_answer_upload" boolean DEFAULT false NOT NULL,
	"show_question_points" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_authUserId_unique" UNIQUE("auth_user_id")
);
--> statement-breakpoint
CREATE TABLE "ai_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"attempt" smallint DEFAULT 1 NOT NULL,
	"origin" "ai_call_origin" NOT NULL,
	"kind" "ai_call_kind" NOT NULL,
	"account_id" uuid,
	"quiz_id" uuid,
	"provider" text,
	"model" text,
	"prompt_version" text,
	"status" "ai_call_status" NOT NULL,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"response" jsonb,
	"reply_text" text,
	"input_tokens" integer,
	"cached_input_tokens" integer,
	"output_tokens" integer,
	"cost_usd" double precision,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"max_questions_per_quiz" integer DEFAULT 75 NOT NULL,
	"extraction_model" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_settings_single_row" CHECK ("app_settings"."id" = 1),
	CONSTRAINT "app_settings_max_questions" CHECK ("app_settings"."max_questions_per_quiz" between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "child_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"birth_year" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "extraction_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" "extraction_job_status" DEFAULT 'queued' NOT NULL,
	"model" text NOT NULL,
	"files" jsonb NOT NULL,
	"run_id" uuid,
	"quiz_id" uuid,
	"reason" text,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "quiz_assignments" (
	"quiz_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_assignments_quiz_id_profile_id_pk" PRIMARY KEY("quiz_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_kind" "quiz_owner_kind" NOT NULL,
	"account_id" uuid,
	"copied_from_quiz_id" uuid,
	"copied_from_quiz_version" integer,
	"title" text NOT NULL,
	"level" jsonb,
	"duration_minutes" integer,
	"time_limit" time_limit NOT NULL,
	"status" "quiz_status" DEFAULT 'draft' NOT NULL,
	"quiz_version" integer DEFAULT 1 NOT NULL,
	"short_answer_evaluation" "short_answer_evaluation" NOT NULL,
	"descriptive_evaluation" "descriptive_evaluation" NOT NULL,
	"result_visibility" "result_visibility",
	"allow_answer_upload" boolean,
	"show_question_points" boolean,
	"contexts" jsonb NOT NULL,
	"questions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quizzes_owner_check" CHECK (("quizzes"."owner_kind" = 'account') = ("quizzes"."account_id" is not null)),
	CONSTRAINT "quizzes_copied_from_check" CHECK (("quizzes"."copied_from_quiz_id" is null) = ("quizzes"."copied_from_quiz_version" is null))
);
--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_profiles" ADD CONSTRAINT "child_profiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_jobs" ADD CONSTRAINT "extraction_jobs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_jobs" ADD CONSTRAINT "extraction_jobs_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_assignments" ADD CONSTRAINT "quiz_assignments_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_assignments" ADD CONSTRAINT "quiz_assignments_profile_id_child_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."child_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_quiz_id_index" ON "ai_calls" USING btree ("quiz_id");--> statement-breakpoint
CREATE INDEX "ai_calls_account_id_index" ON "ai_calls" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "ai_calls_run_id_index" ON "ai_calls" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "ai_calls_created_at_index" ON "ai_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "child_profiles_account_id_index" ON "child_profiles" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "extraction_jobs_account_id_index" ON "extraction_jobs" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "extraction_jobs_quiz_id_index" ON "extraction_jobs" USING btree ("quiz_id");--> statement-breakpoint
CREATE INDEX "extraction_jobs_status_index" ON "extraction_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "quiz_assignments_profile_id_index" ON "quiz_assignments" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "quizzes_account_id_index" ON "quizzes" USING btree ("account_id");