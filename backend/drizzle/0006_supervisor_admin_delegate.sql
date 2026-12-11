ALTER TABLE "employee_profiles" ADD COLUMN IF NOT EXISTS "is_admin_delegate" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "emp_admin_delegate_idx" ON "employee_profiles" USING btree ("is_admin_delegate") WHERE "is_admin_delegate" = true;
