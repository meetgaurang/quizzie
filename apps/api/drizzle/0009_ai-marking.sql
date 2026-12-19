ALTER TYPE "public"."ai_call_kind" ADD VALUE 'grading';--> statement-breakpoint
ALTER TYPE "public"."ai_call_origin" ADD VALUE 'submission';--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "grading_model" text;--> statement-breakpoint
ALTER TABLE "attempt_answers" ADD COLUMN "ai_grade" jsonb;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "ai_marking" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "attempt_answers" SET "graded_by" = 'parent', "ai_grade" = '{"status":"failed","reason":"This was submitted before AI marking was available."}'::jsonb WHERE "graded_by" = 'ai' AND "grading_status" = 'pending';
