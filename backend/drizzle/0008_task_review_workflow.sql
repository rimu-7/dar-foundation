ALTER TABLE "task_assignments" ALTER COLUMN "status" TYPE varchar(32);
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "review_history" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "supervisor_reviewed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "supervisor_reviewed_by" varchar(36);
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "admin_reviewed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "admin_reviewed_by" varchar(36);
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "last_return_note" text;
--> statement-breakpoint
ALTER TABLE "task_assignments" ADD COLUMN IF NOT EXISTS "last_returned_by_role" varchar(32);
