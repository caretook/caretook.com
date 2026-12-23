CREATE TABLE "provider_place" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "provider_place_provider_place_unique" UNIQUE("provider_id","place_id")
);
--> statement-breakpoint
ALTER TABLE "provider_place" ADD CONSTRAINT "provider_place_provider_fk" FOREIGN KEY ("group_id","provider_id") REFERENCES "public"."provider"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_place" ADD CONSTRAINT "provider_place_place_fk" FOREIGN KEY ("group_id","place_id") REFERENCES "public"."provider"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_place_place_idx" ON "provider_place" USING btree ("place_id");--> statement-breakpoint
-- Hand-written (not generated): the links sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
-- `provider.practice_id`, the one place of before, stays, unread, until a
-- later migration drops it; its values are not copied here.
ALTER PUBLICATION "powersync" ADD TABLE "provider_place";
