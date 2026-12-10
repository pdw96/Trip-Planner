ALTER TABLE "trip_bases" DROP CONSTRAINT "trip_bases_place_id_places_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_bases" ADD CONSTRAINT "trip_bases_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE set null ON UPDATE no action;