CREATE TABLE "upload_ticket" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "file_path" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "source_path" text;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD CONSTRAINT "upload_ticket_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "upload_ticket_expires_at_index" ON "upload_ticket" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_source_path_unique" UNIQUE("source_path");