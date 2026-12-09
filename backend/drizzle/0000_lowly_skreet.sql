CREATE TABLE "attendance_records" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"shift_id" varchar(36),
	"attendance_date" varchar(10) NOT NULL,
	"check_in_at" timestamp with time zone,
	"check_out_at" timestamp with time zone,
	"status" varchar(20) DEFAULT 'present' NOT NULL,
	"late_minutes" integer DEFAULT 0 NOT NULL,
	"worked_minutes" integer DEFAULT 0 NOT NULL,
	"check_in_lat" numeric(10, 7),
	"check_in_lng" numeric(10, 7),
	"check_in_accuracy" integer,
	"check_in_location_mode" varchar(16),
	"check_in_manual_location" varchar(255),
	"check_out_lat" numeric(10, 7),
	"check_out_lng" numeric(10, 7),
	"check_out_location_mode" varchar(16),
	"check_out_manual_location" varchar(255),
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"actor_user_id" varchar(36),
	"actor_role" varchar(32) NOT NULL,
	"action" varchar(100) NOT NULL,
	"entity_type" varchar(60) NOT NULL,
	"entity_id" varchar(64) NOT NULL,
	"metadata" jsonb,
	"ip_address" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_reports" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"attendance_id" varchar(36),
	"report_date" varchar(10) NOT NULL,
	"planned_activities" text,
	"morning_work_location" varchar(255),
	"morning_submitted_at" timestamp with time zone,
	"completed_activities" text,
	"pending_activities" text,
	"challenges_and_comments" text,
	"evening_submitted_at" timestamp with time zone,
	"attachment_urls" jsonb,
	"status" varchar(24) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"code" varchar(20) NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_name_unique" UNIQUE("name"),
	CONSTRAINT "departments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "employee_profiles" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"employee_code" varchar(20) NOT NULL,
	"department_id" varchar(36) NOT NULL,
	"supervisor_id" varchar(36),
	"shift_id" varchar(36),
	"job_title" varchar(120) NOT NULL,
	"phone" varchar(30) DEFAULT '' NOT NULL,
	"hire_date" varchar(10) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_profiles_employee_code_unique" UNIQUE("employee_code")
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"supervisor_id" varchar(36),
	"leave_type" varchar(24) DEFAULT 'excused' NOT NULL,
	"start_date" varchar(10) NOT NULL,
	"end_date" varchar(10) NOT NULL,
	"total_days" integer DEFAULT 1 NOT NULL,
	"reason" text NOT NULL,
	"attachment_urls" jsonb,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"reviewed_by_id" varchar(36),
	"reviewer_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_ranking_archives" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"period_key" varchar(7) NOT NULL,
	"period_year" integer NOT NULL,
	"period_month" integer NOT NULL,
	"period_label" varchar(40) NOT NULL,
	"winner_employee_id" varchar(36),
	"winner_employee_code" varchar(32),
	"winner_name" varchar(120),
	"winner_department" varchar(80),
	"winner_supervisor" varchar(120),
	"winner_avg_score" numeric(5, 1),
	"winner_letter_grade" varchar(2),
	"winner_evaluations_count" integer DEFAULT 0 NOT NULL,
	"winner_days_present" integer DEFAULT 0 NOT NULL,
	"winner_on_time_rate" integer DEFAULT 0 NOT NULL,
	"total_ranked_staff" integer DEFAULT 0 NOT NULL,
	"generated_by_user_id" varchar(36),
	"generated_by_name" varchar(120),
	"notes" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_ranking_entries" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"archive_id" varchar(36) NOT NULL,
	"period_key" varchar(7) NOT NULL,
	"rank_position" integer NOT NULL,
	"employee_id" varchar(36),
	"employee_code" varchar(32) NOT NULL,
	"employee_name" varchar(120) NOT NULL,
	"department_name" varchar(80) NOT NULL,
	"supervisor_name" varchar(120) NOT NULL,
	"avg_score" numeric(5, 1) DEFAULT '0.0' NOT NULL,
	"letter_grade" varchar(2) DEFAULT 'F' NOT NULL,
	"evaluations_count" integer DEFAULT 0 NOT NULL,
	"days_present" integer DEFAULT 0 NOT NULL,
	"on_time_rate" integer DEFAULT 0 NOT NULL,
	"total_late_minutes" integer DEFAULT 0 NOT NULL,
	"total_worked_minutes" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"recipient_user_id" varchar(36) NOT NULL,
	"title" varchar(160) NOT NULL,
	"message" text NOT NULL,
	"type" varchar(32) DEFAULT 'system' NOT NULL,
	"href" varchar(255),
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "performance_grades" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"evaluator_id" varchar(36) NOT NULL,
	"daily_report_id" varchar(36),
	"evaluation_date" varchar(10) NOT NULL,
	"task_completion_score" integer NOT NULL,
	"work_quality_score" integer NOT NULL,
	"timely_reporting_score" integer NOT NULL,
	"productivity_score" integer NOT NULL,
	"discipline_teamwork_score" integer NOT NULL,
	"total_score" integer NOT NULL,
	"letter_grade" varchar(2) NOT NULL,
	"is_auto_calculated" boolean DEFAULT false NOT NULL,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_settings" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"rankings_published" boolean DEFAULT false NOT NULL,
	"rankings_published_at" timestamp with time zone,
	"rankings_published_by" varchar(36),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"start_time" varchar(5) NOT NULL,
	"end_time" varchar(5) NOT NULL,
	"grace_period_minutes" integer DEFAULT 15 NOT NULL,
	"is_flexible" boolean DEFAULT false NOT NULL,
	"required_daily_minutes" integer DEFAULT 480 NOT NULL,
	"working_days" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shifts_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "task_assignments" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"parent_task_id" varchar(36),
	"title" varchar(200) NOT NULL,
	"content_markdown" text NOT NULL,
	"priority" varchar(16) DEFAULT 'normal' NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"due_date" varchar(10),
	"sender_id" varchar(36) NOT NULL,
	"recipient_id" varchar(36) NOT NULL,
	"sender_role" varchar(32) NOT NULL,
	"recipient_role" varchar(32) NOT NULL,
	"completion_note" text,
	"completion_attachments" jsonb,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" varchar(36) NOT NULL,
	"impersonated_by" varchar(36),
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" varchar(32) DEFAULT 'employee' NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"banned" boolean DEFAULT false NOT NULL,
	"ban_reason" text,
	"ban_expires" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"identifier" varchar(255) NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_attendance_id_attendance_records_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendance_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profiles" ADD CONSTRAINT "employee_profiles_id_user_id_fk" FOREIGN KEY ("id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profiles" ADD CONSTRAINT "employee_profiles_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profiles" ADD CONSTRAINT "employee_profiles_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profiles" ADD CONSTRAINT "fk_emp_supervisor" FOREIGN KEY ("supervisor_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_supervisor_id_employee_profiles_id_fk" FOREIGN KEY ("supervisor_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_reviewed_by_id_employee_profiles_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_ranking_archives" ADD CONSTRAINT "monthly_ranking_archives_generated_by_user_id_user_id_fk" FOREIGN KEY ("generated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_ranking_archives" ADD CONSTRAINT "fk_rank_arch_winner" FOREIGN KEY ("winner_employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_ranking_entries" ADD CONSTRAINT "fk_rank_entry_arch" FOREIGN KEY ("archive_id") REFERENCES "public"."monthly_ranking_archives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_ranking_entries" ADD CONSTRAINT "fk_rank_entry_emp" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_grades" ADD CONSTRAINT "performance_grades_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_grades" ADD CONSTRAINT "performance_grades_evaluator_id_employee_profiles_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_grades" ADD CONSTRAINT "performance_grades_daily_report_id_daily_reports_id_fk" FOREIGN KEY ("daily_report_id") REFERENCES "public"."daily_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_settings" ADD CONSTRAINT "portal_settings_rankings_published_by_user_id_fk" FOREIGN KEY ("rankings_published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_sender_id_employee_profiles_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_recipient_id_employee_profiles_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignments" ADD CONSTRAINT "fk_task_parent" FOREIGN KEY ("parent_task_id") REFERENCES "public"."task_assignments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uniq_employee_attendance_date" ON "attendance_records" USING btree ("employee_id","attendance_date");--> statement-breakpoint
CREATE INDEX "att_date_idx" ON "attendance_records" USING btree ("attendance_date");--> statement-breakpoint
CREATE INDEX "att_status_idx" ON "attendance_records" USING btree ("status");--> statement-breakpoint
CREATE INDEX "audit_actor_idx" ON "audit_logs" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "audit_action_idx" ON "audit_logs" USING btree ("action");--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uniq_employee_report_date" ON "daily_reports" USING btree ("employee_id","report_date");--> statement-breakpoint
CREATE INDEX "report_date_idx" ON "daily_reports" USING btree ("report_date");--> statement-breakpoint
CREATE INDEX "report_status_idx" ON "daily_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "emp_dept_idx" ON "employee_profiles" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "emp_supervisor_idx" ON "employee_profiles" USING btree ("supervisor_id");--> statement-breakpoint
CREATE INDEX "emp_shift_idx" ON "employee_profiles" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "emp_active_idx" ON "employee_profiles" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "leave_emp_status_idx" ON "leave_requests" USING btree ("employee_id","status");--> statement-breakpoint
CREATE INDEX "leave_dates_idx" ON "leave_requests" USING btree ("start_date","end_date");--> statement-breakpoint
CREATE INDEX "leave_sup_status_idx" ON "leave_requests" USING btree ("supervisor_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_rank_archives_period" ON "monthly_ranking_archives" USING btree ("period_key");--> statement-breakpoint
CREATE INDEX "rank_arch_year_month_idx" ON "monthly_ranking_archives" USING btree ("period_year","period_month");--> statement-breakpoint
CREATE INDEX "rank_arch_winner_idx" ON "monthly_ranking_archives" USING btree ("winner_employee_id");--> statement-breakpoint
CREATE INDEX "rank_entry_archive_idx" ON "monthly_ranking_entries" USING btree ("archive_id","rank_position");--> statement-breakpoint
CREATE INDEX "rank_entry_period_idx" ON "monthly_ranking_entries" USING btree ("period_key");--> statement-breakpoint
CREATE INDEX "rank_entry_emp_idx" ON "monthly_ranking_entries" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "notif_recipient_idx" ON "notifications" USING btree ("recipient_user_id");--> statement-breakpoint
CREATE INDEX "notif_unread_idx" ON "notifications" USING btree ("recipient_user_id","is_read");--> statement-breakpoint
CREATE INDEX "notif_created_idx" ON "notifications" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uniq_employee_eval_date" ON "performance_grades" USING btree ("employee_id","evaluation_date");--> statement-breakpoint
CREATE INDEX "grade_eval_date_idx" ON "performance_grades" USING btree ("evaluation_date");--> statement-breakpoint
CREATE INDEX "grade_evaluator_idx" ON "performance_grades" USING btree ("evaluator_id");--> statement-breakpoint
CREATE INDEX "task_recipient_created_idx" ON "task_assignments" USING btree ("recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "task_sender_created_idx" ON "task_assignments" USING btree ("sender_id","created_at");--> statement-breakpoint
CREATE INDEX "task_parent_idx" ON "task_assignments" USING btree ("parent_task_id");--> statement-breakpoint
CREATE INDEX "task_status_idx" ON "task_assignments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_role_idx" ON "user" USING btree ("role");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");