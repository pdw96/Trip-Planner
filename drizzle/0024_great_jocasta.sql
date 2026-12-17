ALTER TABLE "schedule_items" DROP CONSTRAINT "schedule_items_spine_no_bone_place_check";--> statement-breakpoint
ALTER TABLE "places" ALTER COLUMN "google_place_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "kakao_place_id" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "kakao_name" text;--> statement-breakpoint
ALTER TABLE "schedule_items" ADD COLUMN "place_kakao_id" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "kind" text;--> statement-breakpoint
CREATE UNIQUE INDEX "places_trip_kakao_place_idx" ON "places" USING btree ("trip_id","kakao_place_id");--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_one_source_check" CHECK (("places"."google_place_id" IS NULL) <> ("places"."kakao_place_id" IS NULL));--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_kakao_name_check" CHECK (("places"."kakao_place_id" IS NULL) = ("places"."kakao_name" IS NULL));--> statement-breakpoint
ALTER TABLE "schedule_items" ADD CONSTRAINT "schedule_items_bone_one_source_check" CHECK ("schedule_items"."place_google_id" IS NULL OR "schedule_items"."place_kakao_id" IS NULL);--> statement-breakpoint
ALTER TABLE "schedule_items" ADD CONSTRAINT "schedule_items_spine_no_bone_place_check" CHECK ("schedule_items"."for_user_id" IS NOT NULL OR ("schedule_items"."place_google_id" IS NULL AND "schedule_items"."place_kakao_id" IS NULL AND "schedule_items"."place_lat" IS NULL AND "schedule_items"."place_lng" IS NULL AND "schedule_items"."place_coords_fetched_at" IS NULL));--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_kind_check" CHECK ("trips"."kind" IS NULL OR "trips"."kind" IN ('domestic', 'overseas'));