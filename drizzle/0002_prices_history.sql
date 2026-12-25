CREATE TABLE "price_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"supplier" text DEFAULT '' NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"unit" text DEFAULT 'ea' NOT NULL,
	"cost_cents" integer NOT NULL,
	"coverage_sqft" numeric(8, 1),
	"use_for" text,
	"match_key" text NOT NULL,
	"source" text DEFAULT 'typed' NOT NULL,
	"file_name" text,
	"priced_on" date NOT NULL,
	"previous_cents" integer,
	"previous_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "costs" ADD COLUMN "worker_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "type" text;--> statement-breakpoint
ALTER TABLE "line_items" ADD COLUMN "basis" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "price_items_match" ON "price_items" USING btree ("business_id","match_key");--> statement-breakpoint
CREATE INDEX "price_items_name" ON "price_items" USING btree ("business_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "price_items_use" ON "price_items" USING btree ("business_id","use_for") WHERE use_for is not null;--> statement-breakpoint
CREATE INDEX "recovery_codes_user" ON "recovery_codes" USING btree ("user_id");--> statement-breakpoint

-- The same protection every other tenant table has in 0001_security.sql.
ALTER TABLE price_items ADD CONSTRAINT price_items_business_fk FOREIGN KEY (business_id) REFERENCES businesses (id);
--> statement-breakpoint
ALTER TABLE price_items ADD CONSTRAINT price_items_cost CHECK (cost_cents > 0);
--> statement-breakpoint
ALTER TABLE price_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON price_items USING (business_id = app_business()) WITH CHECK (business_id = app_business());
--> statement-breakpoint
CREATE POLICY staff_only ON price_items AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON price_items, recovery_codes TO scopelock_app;
--> statement-breakpoint
ALTER TABLE recovery_codes ADD CONSTRAINT recovery_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--> statement-breakpoint
-- A cost can only name a worker from the same business.
CREATE UNIQUE INDEX IF NOT EXISTS workers_tenant ON workers (business_id, id);
--> statement-breakpoint
ALTER TABLE costs ADD CONSTRAINT costs_worker_id_fk FOREIGN KEY (business_id, worker_id) REFERENCES workers (business_id, id);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION purge_business_internal(b uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text; u uuid[];
BEGIN
  SELECT array_agg(user_id) INTO u FROM memberships WHERE business_id = b;
  UPDATE businesses SET logo_file_id = NULL WHERE id = b;
  FOREACH t IN ARRAY ARRAY['approvals','document_versions','share_links','invoice_sources','payments','costs','line_items',
    'request_items','requests','scope_items','invoices','change_orders','quotes','notes','appointments','activity','file_blobs',
    'files','jobs','customers','workers','price_items','counters','alert_snoozes','ai_runs','memberships'] LOOP
    EXECUTE format('DELETE FROM %I WHERE business_id = $1', t) USING b;
  END LOOP;
  DELETE FROM businesses WHERE id = b;
  DELETE FROM users WHERE id = ANY(u) AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id);
END $$;
