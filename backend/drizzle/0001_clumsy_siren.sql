CREATE TABLE "background_jobs" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"kind" varchar(32) NOT NULL,
	"dedupe_key" varchar(200) NOT NULL,
	"requested_by" varchar(36),
	"payload" jsonb NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"lease_token" varchar(36),
	"result" jsonb,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "job_artifacts" (
	"job_id" varchar(36) NOT NULL,
	"generation" varchar(36) NOT NULL,
	"part" integer NOT NULL,
	"content" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_idempotency" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"response" text NOT NULL,
	"status" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "background_jobs_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_artifacts" ADD CONSTRAINT "job_artifacts_job_id_background_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."background_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_active_dedupe_idx" ON "background_jobs" USING btree ("dedupe_key") WHERE "background_jobs"."status" IN ('pending', 'running');--> statement-breakpoint
CREATE INDEX "jobs_claim_idx" ON "background_jobs" USING btree ("status","available_at");--> statement-breakpoint
CREATE INDEX "jobs_lease_idx" ON "background_jobs" USING btree ("lease_until") WHERE "background_jobs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "jobs_owner_idx" ON "background_jobs" USING btree ("requested_by","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "job_artifact_part_idx" ON "job_artifacts" USING btree ("job_id","generation","part");--> statement-breakpoint
CREATE INDEX "idempotency_expiry_idx" ON "request_idempotency" USING btree ("expires_at");