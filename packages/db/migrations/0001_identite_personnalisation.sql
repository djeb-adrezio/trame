CREATE TABLE "brand_asset" (
	"organization_id" text NOT NULL,
	"kind" text NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL,
	"width" integer,
	"height" integer,
	"bytes" integer NOT NULL,
	"hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_asset_organization_id_kind_pk" PRIMARY KEY("organization_id","kind")
);
--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "legal_name" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "socials" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "catalog_title" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "catalog_intro" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "legal_notice" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "icon_url" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "banner_url" text;--> statement-breakpoint
ALTER TABLE "brand_asset" ADD CONSTRAINT "brand_asset_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;