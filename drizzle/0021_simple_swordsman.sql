ALTER TABLE "trips" DROP CONSTRAINT "trips_country_code_check";--> statement-breakpoint
ALTER TABLE "trips" DROP COLUMN "destination";--> statement-breakpoint
ALTER TABLE "trips" DROP COLUMN "country_code";