ALTER TABLE "places" ADD COLUMN "country_place_id" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "region_place_id" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "city_place_id" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "region_source" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "region_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_region_source_check" CHECK ("places"."region_source" in ('google', 'user'));