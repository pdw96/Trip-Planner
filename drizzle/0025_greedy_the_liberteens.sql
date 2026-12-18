ALTER TABLE "places" ADD COLUMN "kr_sgg_code" text;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "kakao_misses" smallint;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_kr_sgg_code_check" CHECK ("places"."kr_sgg_code" IS NULL OR ("places"."kakao_place_id" IS NOT NULL AND "places"."kr_sgg_code" ~ '^[0-9]{5}$'));--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_kakao_misses_check" CHECK ("places"."kakao_misses" IS NULL OR ("places"."kakao_place_id" IS NOT NULL AND "places"."kakao_misses" >= 0));