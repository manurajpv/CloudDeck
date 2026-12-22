CREATE TABLE "environment_access_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"environment_id" text NOT NULL,
	"user_email" text NOT NULL,
	"permission" text NOT NULL,
	"scope" jsonb NOT NULL,
	"expires_at" timestamp with time zone
);
