CREATE TABLE "media_sources" (
	"path" text PRIMARY KEY NOT NULL,
	"media_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_sources" ADD CONSTRAINT "media_sources_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_sources_media_id_index" ON "media_sources" USING btree ("media_id");