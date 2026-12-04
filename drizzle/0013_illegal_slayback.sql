CREATE TABLE "purge_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sessions_deleted" integer NOT NULL,
	"verifications_deleted" integer NOT NULL,
	"sessions_cleared" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "purge_runs_ran_at_idx" ON "purge_runs" USING btree ("ran_at");