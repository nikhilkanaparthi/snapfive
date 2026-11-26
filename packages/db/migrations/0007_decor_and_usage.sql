CREATE TYPE "public"."media_kind" AS ENUM('image', 'video', 'audio');--> statement-breakpoint
CREATE TYPE "public"."overlay_mode" AS ENUM('dark', 'light', 'blur');--> statement-breakpoint
CREATE TYPE "public"."theme_font" AS ENUM('serif', 'serif_italic', 'sans');--> statement-breakpoint
CREATE TYPE "public"."theme_placement" AS ENUM('cover', 'cover_and_grid');--> statement-breakpoint
CREATE TYPE "public"."theme_transition" AS ENUM('crossfade', 'zoom');--> statement-breakpoint
CREATE TYPE "public"."vibe_preset" AS ENUM('royal', 'floral', 'minimal', 'party', 'corporate', 'custom');--> statement-breakpoint
CREATE TABLE "theme_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"theme_id" uuid NOT NULL,
	"kind" "media_kind" NOT NULL,
	"object_key" uuid DEFAULT gen_random_uuid() NOT NULL,
	"poster_key" uuid,
	"filename" text,
	"mime_type" text,
	"width" integer,
	"height" integer,
	"duration_sec" integer,
	"bytes" bigint NOT NULL,
	"processed_bytes" bigint,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"status" "photo_status" DEFAULT 'pending' NOT NULL,
	"upload_id" text,
	"uploaded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "theme_media_object_key_unique" UNIQUE("object_key")
);
--> statement-breakpoint
CREATE TABLE "themes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"album_id" uuid,
	"preset" "vibe_preset" DEFAULT 'minimal' NOT NULL,
	"accent" text DEFAULT '#c9a45c' NOT NULL,
	"font" "theme_font" DEFAULT 'serif' NOT NULL,
	"overlay_mode" "overlay_mode" DEFAULT 'dark' NOT NULL,
	"overlay_strength" integer DEFAULT 35 NOT NULL,
	"transition" "theme_transition" DEFAULT 'crossfade' NOT NULL,
	"interval_sec" integer DEFAULT 8 NOT NULL,
	"placement" "theme_placement" DEFAULT 'cover' NOT NULL,
	"shuffle" boolean DEFAULT false NOT NULL,
	"music_media_id" uuid,
	"music_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "theme_interval" CHECK ("themes"."interval_sec" BETWEEN 5 AND 15),
	CONSTRAINT "theme_overlay" CHECK ("themes"."overlay_strength" BETWEEN 0 AND 80),
	CONSTRAINT "theme_accent" CHECK ("themes"."accent" ~ '^#[0-9a-fA-F]{6}$')
);
--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "web_bytes" bigint;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "thumb_bytes" bigint;--> statement-breakpoint
ALTER TABLE "theme_media" ADD CONSTRAINT "theme_media_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theme_media" ADD CONSTRAINT "theme_media_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theme_media" ADD CONSTRAINT "theme_media_theme_id_themes_id_fk" FOREIGN KEY ("theme_id") REFERENCES "public"."themes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theme_media" ADD CONSTRAINT "theme_media_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "themes" ADD CONSTRAINT "themes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "themes" ADD CONSTRAINT "themes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "themes" ADD CONSTRAINT "themes_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "theme_media_theme_id_index" ON "theme_media" USING btree ("theme_id");--> statement-breakpoint
CREATE INDEX "theme_media_event_id_index" ON "theme_media" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_event_theme" ON "themes" USING btree ("event_id") WHERE album_id IS NULL AND deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_album_theme" ON "themes" USING btree ("album_id") WHERE album_id IS NOT NULL AND deleted_at IS NULL;