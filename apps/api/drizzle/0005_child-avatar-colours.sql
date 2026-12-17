CREATE TYPE "public"."avatar_color" AS ENUM('sky', 'violet', 'teal', 'orange', 'pink', 'lime', 'indigo', 'yellow', 'cyan', 'fuchsia');--> statement-breakpoint
ALTER TABLE "child_profiles" ADD COLUMN "avatar_color" "avatar_color" DEFAULT 'sky' NOT NULL;--> statement-breakpoint
UPDATE "child_profiles" AS "profile"
SET "avatar_color" = (enum_range(NULL::"avatar_color"))["ranked"."position" % 10 + 1]
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "account_id" ORDER BY "created_at", "id") - 1 AS "position"
  FROM "child_profiles"
) AS "ranked"
WHERE "profile"."id" = "ranked"."id";
