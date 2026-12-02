CREATE TABLE "studio"."project_service_links" (
	"project_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_service_links_project_id_service_id_pk" PRIMARY KEY("project_id","service_id")
);
--> statement-breakpoint
ALTER TABLE "studio"."project_service_links" ADD CONSTRAINT "project_service_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_service_links" ADD CONSTRAINT "project_service_links_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "studio"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_service_links_service_idx" ON "studio"."project_service_links" USING btree ("service_id","project_id");