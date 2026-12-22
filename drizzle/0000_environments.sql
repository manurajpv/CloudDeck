DROP TABLE IF EXISTS "environment_connections";
--> statement-breakpoint
DROP TABLE IF EXISTS "environments";
--> statement-breakpoint
DROP TABLE IF EXISTS "service_account_keys";
--> statement-breakpoint
DROP TABLE IF EXISTS "schema_migrations";
--> statement-breakpoint
CREATE TABLE "environment_connections" (
	"environment_id" text NOT NULL,
	"capability" text NOT NULL,
	"mode" text NOT NULL,
	"service_account" text NOT NULL,
	"impersonator_service_account" text,
	"status" text NOT NULL,
	"checked_at" timestamp with time zone,
	CONSTRAINT "environment_connections_environment_id_capability_pk" PRIMARY KEY("environment_id","capability")
);
--> statement-breakpoint
CREATE TABLE "environments" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tier" text NOT NULL,
	"project_id" text NOT NULL,
	"regions" text[] DEFAULT '{}'::text[] NOT NULL,
	"zones" text[] DEFAULT '{}'::text[] NOT NULL,
	"default_impersonator_service_account" text,
	"production_approval_required" boolean DEFAULT false NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "environment_connections" ADD CONSTRAINT "environment_connections_environment_id_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environments"("id") ON DELETE cascade ON UPDATE no action;