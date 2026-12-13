CREATE TABLE "child_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "child_devices_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "child_profiles" ADD COLUMN "device_link_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "child_devices" ADD CONSTRAINT "child_devices_profile_id_child_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."child_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "child_devices_profile_id_index" ON "child_devices" USING btree ("profile_id");