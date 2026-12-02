CREATE TYPE "public"."media_lifecycle" AS ENUM('active', 'pending_delete');--> statement-breakpoint
CREATE TYPE "public"."upload_state" AS ENUM('issued', 'processing', 'retryable', 'reconcile', 'complete');--> statement-breakpoint
ALTER TABLE "banners" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "brands" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "website_content" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "lifecycle" "media_lifecycle" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "deletion_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "deletion_requested_by" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "state" "upload_state" DEFAULT 'issued' NOT NULL;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "payload_digest" text;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "expected_path" text;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "expected_size" integer;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "attempt_id" text;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "upload_ticket" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_deletion_requested_by_user_id_fk" FOREIGN KEY ("deletion_requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;