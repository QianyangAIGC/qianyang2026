CREATE TABLE "studio"."ai_gateway_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"session_id" uuid,
	"status" text DEFAULT 'running' NOT NULL,
	"lease_until" timestamp with time zone NOT NULL,
	"stop_requested" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gateway_runs_status_valid" CHECK ("studio"."ai_gateway_runs"."status" IN ('running', 'completed', 'failed', 'stopped', 'timeout'))
);
--> statement-breakpoint
ALTER TABLE "studio"."chat_sessions" ALTER COLUMN "profile_version_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."ai_providers" ADD COLUMN "gateway_config" jsonb;--> statement-breakpoint
ALTER TABLE "studio"."ai_providers" ADD COLUMN "gateway_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."ai_providers" ADD COLUMN "gateway_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."ai_providers" ADD COLUMN "gateway_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "studio"."api_usage_logs" ADD COLUMN "usage_reported" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."ai_gateway_runs" ADD CONSTRAINT "ai_gateway_runs_provider_id_ai_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "studio"."ai_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_gateway_runs" ADD CONSTRAINT "ai_gateway_runs_model_id_ai_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "studio"."ai_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_gateway_runs" ADD CONSTRAINT "ai_gateway_runs_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "studio"."chat_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gateway_runs_provider_time_idx" ON "studio"."ai_gateway_runs" USING btree ("provider_id","created_at");--> statement-breakpoint
CREATE INDEX "gateway_runs_provider_lease_idx" ON "studio"."ai_gateway_runs" USING btree ("provider_id","lease_until") WHERE "studio"."ai_gateway_runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "gateway_runs_session_idx" ON "studio"."ai_gateway_runs" USING btree ("session_id","status","lease_until");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_providers_gateway_default_uq" ON "studio"."ai_providers" USING btree ("gateway_default") WHERE "studio"."ai_providers"."gateway_default";--> statement-breakpoint
ALTER TABLE "studio"."ai_providers" ADD CONSTRAINT "ai_providers_gateway_default_enabled" CHECK (NOT "studio"."ai_providers"."gateway_default" OR ("studio"."ai_providers"."enabled" AND "studio"."ai_providers"."gateway_config" IS NOT NULL));