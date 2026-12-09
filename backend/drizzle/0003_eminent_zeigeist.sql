CREATE SEQUENCE "public"."employee_code_sequence" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 2 CACHE 1;--> statement-breakpoint
CREATE TABLE "transaction_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tags" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "uploaded_assets" (
	"key" varchar(255) PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"uploaded_by" varchar(36) NOT NULL,
	"profile_id" varchar(36),
	"purpose" varchar(20) NOT NULL,
	"bytes" integer NOT NULL,
	"status" varchar(16) DEFAULT 'ready' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uploaded_assets_url_unique" UNIQUE("url")
);
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD COLUMN "employee_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "performance_grades" ADD COLUMN "employee_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "activation_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "uploaded_assets" ADD CONSTRAINT "uploaded_assets_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uploaded_assets" ADD CONSTRAINT "uploaded_assets_profile_id_employee_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbox_created_idx" ON "transaction_outbox" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "asset_owner_created_idx" ON "uploaded_assets" USING btree ("uploaded_by","created_at");--> statement-breakpoint
CREATE INDEX "employee_location_point_idx" ON "employee_locations" USING btree ("session_id","point_id");
--> statement-breakpoint
-- Never reset an existing password or ban flag. Legacy shared activation credentials expire.
UPDATE "user" SET activation_expires_at=now() WHERE must_change_password=true AND activation_expires_at IS NULL;
--> statement-breakpoint
SELECT setval('employee_code_sequence',GREATEST(2,COALESCE((SELECT MAX(substring(employee_code FROM '^DCF-([0-9]+)$')::bigint)+1 FROM employee_profiles WHERE employee_code ~ '^DCF-[0-9]+$'),2)),false);
--> statement-breakpoint
-- Best available legacy metadata is explicitly labelled; exact historical values cannot be reconstructed.
UPDATE attendance_records a SET employee_snapshot=jsonb_build_object(
 'name',u.name,'employeeCode',p.employee_code,'departmentName',COALESCE(d.name,'—'),
 'supervisorName',COALESCE(su.name,'—'),'supervisorId',p.supervisor_id,
 'requiredDailyMinutes',COALESCE((SELECT historical_shift.required_daily_minutes FROM shifts historical_shift WHERE historical_shift.id=a.shift_id),480),'role',u.role,
 'shiftStartTime',(SELECT historical_shift.start_time FROM shifts historical_shift WHERE historical_shift.id=a.shift_id),'shiftEndTime',(SELECT historical_shift.end_time FROM shifts historical_shift WHERE historical_shift.id=a.shift_id),'origin','legacy_backfill')
FROM employee_profiles p JOIN "user" u ON u.id=p.id
LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN "user" su ON su.id=p.supervisor_id
WHERE a.employee_id=p.id AND a.employee_snapshot IS NULL;
--> statement-breakpoint
UPDATE performance_grades g SET employee_snapshot=COALESCE(
 (SELECT a.employee_snapshot FROM attendance_records a WHERE a.employee_id=g.employee_id AND a.attendance_date=g.evaluation_date),
 (SELECT jsonb_build_object('name',u.name,'employeeCode',p.employee_code,'departmentName',COALESCE(d.name,'—'),'supervisorName',COALESCE(su.name,'—'),'supervisorId',p.supervisor_id,'requiredDailyMinutes',COALESCE(s.required_daily_minutes,480),'role',u.role,'shiftStartTime',s.start_time,'shiftEndTime',s.end_time,'origin','legacy_backfill') FROM employee_profiles p JOIN "user" u ON u.id=p.id LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN "user" su ON su.id=p.supervisor_id LEFT JOIN shifts s ON s.id=p.shift_id WHERE p.id=g.employee_id)) WHERE g.employee_snapshot IS NULL;

--> statement-breakpoint
-- Automatic grades are provisional; release reports previously locked by an automatic score.
UPDATE daily_reports r SET status='completed' WHERE r.status='graded' AND r.evening_submitted_at IS NOT NULL AND EXISTS (SELECT 1 FROM performance_grades g WHERE g.employee_id=r.employee_id AND g.evaluation_date=r.report_date AND g.is_auto_calculated=true);
