CREATE TABLE "email_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"slot" text NOT NULL,
	"fire_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'booking' NOT NULL,
	"provider_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "email_jobs_slot_idx" ON "email_jobs" USING btree ("slot");--> statement-breakpoint
CREATE INDEX "email_jobs_status_idx" ON "email_jobs" USING btree ("status","fire_at");