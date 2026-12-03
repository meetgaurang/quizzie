CREATE TYPE "public"."descriptive_evaluation" AS ENUM('ai_auto', 'ai_suggest', 'manual');--> statement-breakpoint
CREATE TYPE "public"."result_visibility" AS ENUM('score_only', 'score_and_results', 'score_results_and_answers');--> statement-breakpoint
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
	"descriptive_evaluation_default" "descriptive_evaluation" DEFAULT 'ai_auto' NOT NULL,
	"allow_answer_upload" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_authUserId_unique" UNIQUE("auth_user_id")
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
ALTER TABLE "child_profiles" ADD CONSTRAINT "child_profiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "child_profiles_account_id_index" ON "child_profiles" USING btree ("account_id");