ALTER TABLE "enquiries" ADD COLUMN "payload_digest" text;--> statement-breakpoint
CREATE INDEX "enquiries_payload_digest_created_at_index" ON "enquiries" USING btree ("payload_digest","created_at");