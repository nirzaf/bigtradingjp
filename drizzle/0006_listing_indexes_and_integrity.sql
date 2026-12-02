UPDATE "user" SET "banned" = false WHERE "banned" IS NULL;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "banned" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "media_created_at_id_index" ON "media" USING btree ("created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "products_updated_at_id_index" ON "products" USING btree ("updated_at" DESC NULLS FIRST,"id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_nonnegative_measurements" CHECK ("products"."mileage_km" >= 0 and "products"."operating_hours" >= 0 and "products"."price_minor" >= 0);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_price_currency_pair" CHECK (("products"."price_minor" is null) = ("products"."currency" is null));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role_supported" CHECK ("user"."role" in ('admin', 'staff'));