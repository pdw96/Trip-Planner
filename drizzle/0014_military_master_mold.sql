CREATE TABLE "schedule_item_people" (
	"schedule_item_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_item_people_schedule_item_id_user_id_pk" PRIMARY KEY("schedule_item_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "schedule_items" ADD COLUMN "place_google_id" text;--> statement-breakpoint
ALTER TABLE "schedule_items" ADD COLUMN "place_lat" double precision;--> statement-breakpoint
ALTER TABLE "schedule_items" ADD COLUMN "place_lng" double precision;--> statement-breakpoint
ALTER TABLE "schedule_items" ADD COLUMN "place_coords_fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "schedule_item_people" ADD CONSTRAINT "schedule_item_people_schedule_item_id_schedule_items_id_fk" FOREIGN KEY ("schedule_item_id") REFERENCES "public"."schedule_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_item_people" ADD CONSTRAINT "schedule_item_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_item_people_user_id_idx" ON "schedule_item_people" USING btree ("user_id");