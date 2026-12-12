ALTER TABLE "attendance_records" ADD COLUMN IF NOT EXISTS "is_early_checkout" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN IF NOT EXISTS "early_checkout_minutes" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN IF NOT EXISTS "checkout_undo_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN IF NOT EXISTS "checkout_events" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "att_early_checkout_idx" ON "attendance_records" USING btree ("attendance_date") WHERE "is_early_checkout" = true;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "att_undo_count_idx" ON "attendance_records" USING btree ("attendance_date") WHERE "checkout_undo_count" > 0;
