ALTER TABLE "attempts" DROP CONSTRAINT "attempts_quizId_profileId_unique";--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "attempt_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_assignments" ADD COLUMN "attempts_allowed" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "attempts_one_in_progress" ON "attempts" USING btree ("quiz_id","profile_id") WHERE "attempts"."status" = 'in_progress';--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_quizId_profileId_attemptNumber_unique" UNIQUE("quiz_id","profile_id","attempt_number");