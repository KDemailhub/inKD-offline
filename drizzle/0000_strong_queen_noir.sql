CREATE TABLE "access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"designation" text,
	"address" text,
	"pin_code" text,
	"mobile" text,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending_otp' NOT NULL,
	"otp_hash" text,
	"otp_expires_at" timestamp with time zone,
	"otp_attempts" integer DEFAULT 0 NOT NULL,
	"verified_at" timestamp with time zone,
	"reviewer_id" text,
	"reviewer_notes" text,
	"reviewed_at" timestamp with time zone,
	"requester_ip" text,
	"verification_method" text DEFAULT 'email_form' NOT NULL,
	"google_uid" text,
	"mx_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_prompt_presets" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"prompt" text NOT NULL,
	"scope" text DEFAULT 'topic' NOT NULL,
	"created_by" text,
	"admin_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"month" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "album_media" (
	"id" text PRIMARY KEY NOT NULL,
	"album_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "album_tenants" (
	"album_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "album_tenants_album_id_tenant_id_pk" PRIMARY KEY("album_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "albums" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"admin_name" text,
	"name" text NOT NULL,
	"description" text,
	"cover_media_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"admin_name" text,
	"event_type" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text,
	"actor_email" text,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canvas_elements" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"admin_name" text,
	"depth" double precision DEFAULT 0 NOT NULL,
	"width" double precision DEFAULT 300 NOT NULL,
	"height" double precision DEFAULT 180 NOT NULL,
	"kind" text DEFAULT 'rect' NOT NULL,
	"label" text,
	"order_index" integer DEFAULT 0 NOT NULL,
	"rotation" double precision DEFAULT 0 NOT NULL,
	"style" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"x" double precision DEFAULT 0 NOT NULL,
	"y" double precision DEFAULT 0 NOT NULL,
	"z" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_errors" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"user_email" text,
	"tenant_slug" text,
	"message" text NOT NULL,
	"stack" text,
	"url" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "course_canvases" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"admin_name" text,
	"background_color" text,
	"background_fit" text DEFAULT 'cover' NOT NULL,
	"background_url" text,
	"default_frame_bg" text,
	"default_frame_opacity" double precision DEFAULT 0.92 NOT NULL,
	"default_transition_ms" integer DEFAULT 900 NOT NULL,
	"editor_pan_x" double precision DEFAULT 0 NOT NULL,
	"editor_pan_y" double precision DEFAULT 0 NOT NULL,
	"editor_rotation" double precision DEFAULT 0 NOT NULL,
	"editor_zoom" double precision DEFAULT 1 NOT NULL,
	"width" double precision DEFAULT 4000 NOT NULL,
	"height" double precision DEFAULT 2250 NOT NULL,
	"parallax_intensity" text DEFAULT 'subtle' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_canvases_course_id_unique" UNIQUE("course_id")
);
--> statement-breakpoint
CREATE TABLE "course_kb_links" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"kb_entry_id" text NOT NULL,
	"linked_by" text,
	"linked_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "course_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_name" text,
	"created_by" text,
	"name" text NOT NULL,
	"description" text,
	"template_data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "course_tenants" (
	"course_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_tenants_course_id_tenant_id_pk" PRIMARY KEY("course_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"admin_name" text,
	"title" text NOT NULL,
	"description" text,
	"background_url" text,
	"slide_format" text DEFAULT '16:9' NOT NULL,
	"stage_theme" text DEFAULT 'auto' NOT NULL,
	"effects_intensity" text DEFAULT 'normal' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text,
	"template_key" text NOT NULL,
	"to_email" text NOT NULL,
	"subject" text,
	"body_html" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text,
	"template_key" text NOT NULL,
	"trigger_event" text NOT NULL,
	"subject" text NOT NULL,
	"body_html" text NOT NULL,
	"body_text" text,
	"placeholders" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "free_frames" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"admin_name" text,
	"background_color" text,
	"background_url" text,
	"depth" double precision DEFAULT 0 NOT NULL,
	"width" double precision DEFAULT 1280 NOT NULL,
	"height" double precision DEFAULT 720 NOT NULL,
	"label" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"opacity" double precision DEFAULT 1 NOT NULL,
	"rotation" double precision DEFAULT 0 NOT NULL,
	"x" double precision DEFAULT 0 NOT NULL,
	"y" double precision DEFAULT 0 NOT NULL,
	"zoom" double precision DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_resources" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text,
	"resource_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"link_url" text,
	"notes" text,
	"created_by" text,
	"admin_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_blobs" (
	"bucket" text NOT NULL,
	"path" text NOT NULL,
	"content_type" text DEFAULT 'application/octet-stream' NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"owner_uid" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_blobs_bucket_path_pk" PRIMARY KEY("bucket","path")
);
--> statement-breakpoint
CREATE TABLE "media_folder_items" (
	"id" text PRIMARY KEY NOT NULL,
	"folder_id" text NOT NULL,
	"media_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_folders" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"admin_name" text,
	"name" text NOT NULL,
	"parent_id" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"admin_name" text,
	"name" text NOT NULL,
	"display_name" text NOT NULL,
	"type" text NOT NULL,
	"storage_path" text NOT NULL,
	"public_url" text,
	"poster_url" text,
	"file_size" integer,
	"width" integer,
	"height" integer,
	"duration_seconds" double precision,
	"checksum" text,
	"file_missing" boolean DEFAULT false NOT NULL,
	"file_missing_checked_at" timestamp with time zone,
	"metadata" jsonb,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"media_id" text NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_tenants" (
	"media_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_tenants_media_id_tenant_id_pk" PRIMARY KEY("media_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "podcast_plays" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"topic_id" text NOT NULL,
	"played_by" text,
	"admin_name" text,
	"duration_seconds" double precision,
	"completed" boolean,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "presentation_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"admin_name" text,
	"enter_transition" text DEFAULT 'zoom' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"hold_ms" integer DEFAULT 0 NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	"ref_id" text NOT NULL,
	"step_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"email" text,
	"display_name" text,
	"tenant_id" text,
	"ai_credits_limit" integer,
	"allowed_course_ids" text[],
	"allowed_topic_ids" text[],
	"voice_prefs" jsonb,
	"access_code_hash" text,
	"access_code_salt" text,
	"access_code_updated_at" timestamp with time zone,
	"access_expires_at" timestamp with time zone,
	"access_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sentence_media_links" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sentence_index" integer NOT NULL,
	"sentence_text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "super_admin_scopes" (
	"user_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	CONSTRAINT "super_admin_scopes_user_id_tenant_id_pk" PRIMARY KEY("user_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "topic_frames" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"topic_id" text NOT NULL,
	"parent_frame_id" text,
	"admin_name" text,
	"background_color" text,
	"background_url" text,
	"depth" double precision DEFAULT 0 NOT NULL,
	"enter_transition" text DEFAULT 'zoom' NOT NULL,
	"width" double precision DEFAULT 1280 NOT NULL,
	"height" double precision DEFAULT 720 NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"hold_ms" integer DEFAULT 0 NOT NULL,
	"opacity" double precision DEFAULT 1 NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"rotation" double precision DEFAULT 0 NOT NULL,
	"transparent_card" boolean DEFAULT false NOT NULL,
	"x" double precision DEFAULT 0 NOT NULL,
	"y" double precision DEFAULT 0 NOT NULL,
	"zoom" double precision DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_frames_topic_id_unique" UNIQUE("topic_id")
);
--> statement-breakpoint
CREATE TABLE "topic_media" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topic_revisions" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"title" text,
	"content" text,
	"podcast_script" text,
	"saved_by" text,
	"admin_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topic_script_translations" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"language" text NOT NULL,
	"sentences" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"human_edited" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_fingerprint" text DEFAULT '' NOT NULL,
	"source_sentence_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"provider" text,
	"updated_by" text,
	"admin_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topic_subframes" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"topic_id" text NOT NULL,
	"parent_subframe_id" text,
	"admin_name" text,
	"enter_transition" text DEFAULT 'zoom' NOT NULL,
	"width" double precision DEFAULT 640 NOT NULL,
	"height" double precision DEFAULT 360 NOT NULL,
	"hold_ms" integer DEFAULT 0 NOT NULL,
	"label" text,
	"order_index" integer DEFAULT 0 NOT NULL,
	"rotation" double precision DEFAULT 0 NOT NULL,
	"x" double precision DEFAULT 0 NOT NULL,
	"y" double precision DEFAULT 0 NOT NULL,
	"zoom" double precision DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topic_tenants" (
	"topic_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_tenants_topic_id_tenant_id_pk" PRIMARY KEY("topic_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"user_id" text NOT NULL,
	"admin_name" text,
	"title" text NOT NULL,
	"content" text,
	"background_url" text,
	"presenter_notes" text,
	"podcast_script" text,
	"podcast_mode" boolean DEFAULT false NOT NULL,
	"podcast_canvas_enabled" boolean DEFAULT false NOT NULL,
	"podcast_regular_enabled" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"text_template" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_resource_access" (
	"user_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" text NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_resource_access_user_id_resource_type_resource_id_pk" PRIMARY KEY("user_id","resource_type","resource_id")
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"tenant_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_tenants" (
	"user_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_tenants_user_id_tenant_id_pk" PRIMARY KEY("user_id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "watermark_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"enabled_existing" boolean DEFAULT false NOT NULL,
	"enabled_new" boolean DEFAULT true NOT NULL,
	"applied_from" timestamp with time zone DEFAULT now() NOT NULL,
	"caption_text" text DEFAULT 'inKD' NOT NULL,
	"logo_url" text,
	"mark_count" integer DEFAULT 1 NOT NULL,
	"opacity" double precision DEFAULT 0.18 NOT NULL,
	"pattern" text DEFAULT 'roaming' NOT NULL,
	"size_pct" integer DEFAULT 14 NOT NULL,
	"speed_pct" integer DEFAULT 35 NOT NULL,
	"spotlight_dim_opacity" double precision DEFAULT 0.75 NOT NULL,
	"spotlight_radius_px" integer DEFAULT 160 NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watermark_settings_tenant_id_unique" UNIQUE("tenant_id")
);
--> statement-breakpoint
ALTER TABLE "album_media" ADD CONSTRAINT "album_media_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_media" ADD CONSTRAINT "album_media_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_tenants" ADD CONSTRAINT "album_tenants_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_tenants" ADD CONSTRAINT "album_tenants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "albums" ADD CONSTRAINT "albums_cover_media_id_media_items_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."media_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_elements" ADD CONSTRAINT "canvas_elements_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_canvases" ADD CONSTRAINT "course_canvases_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_kb_links" ADD CONSTRAINT "course_kb_links_kb_entry_id_knowledge_resources_id_fk" FOREIGN KEY ("kb_entry_id") REFERENCES "public"."knowledge_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_tenants" ADD CONSTRAINT "course_tenants_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_tenants" ADD CONSTRAINT "course_tenants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "free_frames" ADD CONSTRAINT "free_frames_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_folder_items" ADD CONSTRAINT "media_folder_items_folder_id_media_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."media_folders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_folder_items" ADD CONSTRAINT "media_folder_items_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_tags" ADD CONSTRAINT "media_tags_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_tenants" ADD CONSTRAINT "media_tenants_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_tenants" ADD CONSTRAINT "media_tenants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentation_steps" ADD CONSTRAINT "presentation_steps_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sentence_media_links" ADD CONSTRAINT "sentence_media_links_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sentence_media_links" ADD CONSTRAINT "sentence_media_links_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "super_admin_scopes" ADD CONSTRAINT "super_admin_scopes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_frames" ADD CONSTRAINT "topic_frames_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_frames" ADD CONSTRAINT "topic_frames_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_media" ADD CONSTRAINT "topic_media_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_media" ADD CONSTRAINT "topic_media_media_id_media_items_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_script_translations" ADD CONSTRAINT "topic_script_translations_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_subframes" ADD CONSTRAINT "topic_subframes_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_subframes" ADD CONSTRAINT "topic_subframes_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_tenants" ADD CONSTRAINT "topic_tenants_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_tenants" ADD CONSTRAINT "topic_tenants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tenants" ADD CONSTRAINT "user_tenants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watermark_settings" ADD CONSTRAINT "watermark_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_usage_user_month_idx" ON "ai_usage" USING btree ("user_id","month");--> statement-breakpoint
CREATE UNIQUE INDEX "album_media_unique" ON "album_media" USING btree ("album_id","media_id");--> statement-breakpoint
CREATE INDEX "canvas_elements_course_id_idx" ON "canvas_elements" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "course_kb_links_unique" ON "course_kb_links" USING btree ("kb_entry_id","course_id");--> statement-breakpoint
CREATE INDEX "courses_admin_name_idx" ON "courses" USING btree ("admin_name");--> statement-breakpoint
CREATE UNIQUE INDEX "email_templates_unique" ON "email_templates" USING btree ("tenant_id","template_key");--> statement-breakpoint
CREATE INDEX "free_frames_course_id_idx" ON "free_frames" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_resources_unique" ON "knowledge_resources" USING btree ("course_id","resource_type","resource_id");--> statement-breakpoint
CREATE UNIQUE INDEX "media_folder_items_unique" ON "media_folder_items" USING btree ("folder_id","media_id");--> statement-breakpoint
CREATE UNIQUE INDEX "media_folders_unique_root" ON "media_folders" USING btree ("name","admin_name") WHERE parent_id IS NULL;--> statement-breakpoint
CREATE INDEX "media_items_admin_name_idx" ON "media_items" USING btree ("admin_name");--> statement-breakpoint
CREATE UNIQUE INDEX "media_tags_unique" ON "media_tags" USING btree ("media_id","tag");--> statement-breakpoint
CREATE INDEX "media_tags_media_id_idx" ON "media_tags" USING btree ("media_id");--> statement-breakpoint
CREATE UNIQUE INDEX "presentation_steps_unique" ON "presentation_steps" USING btree ("course_id","kind","ref_id");--> statement-breakpoint
CREATE INDEX "presentation_steps_course_id_idx" ON "presentation_steps" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "rate_limit_user_action_idx" ON "rate_limit" USING btree ("user_id","action");--> statement-breakpoint
CREATE UNIQUE INDEX "sentence_media_links_unique" ON "sentence_media_links" USING btree ("topic_id","sentence_index");--> statement-breakpoint
CREATE INDEX "sentence_media_links_topic_id_idx" ON "sentence_media_links" USING btree ("topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_frames_unique" ON "topic_frames" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "topic_frames_course_id_idx" ON "topic_frames" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_media_unique" ON "topic_media" USING btree ("topic_id","media_id");--> statement-breakpoint
CREATE INDEX "topic_media_topic_id_idx" ON "topic_media" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "topic_revisions_topic_id_idx" ON "topic_revisions" USING btree ("topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_script_translations_topic_lang_idx" ON "topic_script_translations" USING btree ("topic_id","language");--> statement-breakpoint
CREATE INDEX "topic_subframes_topic_id_idx" ON "topic_subframes" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "topics_course_id_idx" ON "topics" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_roles_unique" ON "user_roles" USING btree ("user_id","role","tenant_id");--> statement-breakpoint
CREATE INDEX "user_roles_user_id_idx" ON "user_roles" USING btree ("user_id");