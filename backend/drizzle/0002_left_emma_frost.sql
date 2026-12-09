CREATE TABLE "employee_locations" (
	"employee_id" varchar(36) PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"point_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "location_points" (
	"session_id" uuid NOT NULL,
	"point_id" uuid NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"accuracy_meters" double precision NOT NULL,
	"altitude_meters" double precision,
	"speed_mps" double precision,
	"bearing_degrees" double precision,
	"battery_percent" integer,
	"is_mock" boolean DEFAULT false NOT NULL,
	"precision" varchar(16) NOT NULL,
	"payload_hash" varchar(64) NOT NULL,
	CONSTRAINT "location_points_session_id_point_id_pk" PRIMARY KEY("session_id","point_id"),
	CONSTRAINT "location_point_coordinates_check" CHECK ("location_points"."latitude" BETWEEN -90 AND 90 AND "location_points"."longitude" BETWEEN -180 AND 180 AND "location_points"."accuracy_meters" BETWEEN 0 AND 10000),
	CONSTRAINT "location_point_metadata_check" CHECK (("location_points"."speed_mps" IS NULL OR "location_points"."speed_mps" BETWEEN 0 AND 400) AND ("location_points"."bearing_degrees" IS NULL OR ("location_points"."bearing_degrees" >= 0 AND "location_points"."bearing_degrees" < 360)) AND ("location_points"."battery_percent" IS NULL OR "location_points"."battery_percent" BETWEEN 0 AND 100) AND "location_points"."precision" IN ('precise','approximate','unknown'))
);
--> statement-breakpoint
CREATE TABLE "location_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" varchar(36) NOT NULL,
	"attendance_id" varchar(36) NOT NULL,
	"device_id" uuid NOT NULL,
	"app_version" varchar(40) NOT NULL,
	"consent_version" varchar(40) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"stopped_at" timestamp with time zone,
	"stop_reason" varchar(32),
	"last_received_at" timestamp with time zone,
	CONSTRAINT "location_session_owner_idx" UNIQUE("id","employee_id"),
	CONSTRAINT "location_session_window_check" CHECK ("location_sessions"."expires_at" > "location_sessions"."started_at" AND ("location_sessions"."stopped_at" IS NULL OR "location_sessions"."stopped_at" >= "location_sessions"."started_at"))
);
--> statement-breakpoint
ALTER TABLE "employee_locations" ADD CONSTRAINT "employee_locations_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_locations" ADD CONSTRAINT "employee_location_point_fk" FOREIGN KEY ("session_id","point_id") REFERENCES "public"."location_points"("session_id","point_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_locations" ADD CONSTRAINT "employee_location_owner_fk" FOREIGN KEY ("session_id","employee_id") REFERENCES "public"."location_sessions"("id","employee_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_points" ADD CONSTRAINT "location_point_owner_fk" FOREIGN KEY ("session_id","employee_id") REFERENCES "public"."location_sessions"("id","employee_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_sessions" ADD CONSTRAINT "location_sessions_employee_id_employee_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_sessions" ADD CONSTRAINT "location_sessions_attendance_id_attendance_records_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendance_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "location_history_employee_time_idx" ON "location_points" USING btree ("employee_id","recorded_at","session_id","point_id");--> statement-breakpoint
CREATE INDEX "location_point_retention_idx" ON "location_points" USING btree ("recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "location_one_active_employee_idx" ON "location_sessions" USING btree ("employee_id") WHERE "location_sessions"."stopped_at" IS NULL;--> statement-breakpoint
CREATE INDEX "location_session_attendance_idx" ON "location_sessions" USING btree ("attendance_id");--> statement-breakpoint
CREATE INDEX "location_session_employee_started_idx" ON "location_sessions" USING btree ("employee_id","started_at");--> statement-breakpoint
CREATE INDEX "location_session_expiry_idx" ON "location_sessions" USING btree ("expires_at") WHERE "location_sessions"."stopped_at" IS NULL;