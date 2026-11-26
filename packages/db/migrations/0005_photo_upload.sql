ALTER TABLE "photos" ADD COLUMN "filename" text;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "upload_id" text;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "taken_at" timestamp with time zone;