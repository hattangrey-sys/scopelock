-- Tenant isolation, enforced by the database rather than only by application code.
--
-- The web server connects as scopelock_app, which owns nothing. Every tenant table has row-level security keyed
-- on the transaction setting app.business_id. With no setting, no rows are visible.

CREATE FUNCTION app_business() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.business_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_job() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.job_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint

-- Foreign keys. Composite, so a row can only reference a parent in its own business.
DO $$
DECLARE r record; parent text;
BEGIN
  FOR r IN
    SELECT c.table_name, c.column_name FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.column_name IN
      ('job_id','customer_id','quote_id','change_order_id','invoice_id','request_id','document_version_id','file_id','logo_file_id')
      AND c.table_name <> 'businesses'
  LOOP
    parent := CASE r.column_name
      WHEN 'job_id' THEN 'jobs' WHEN 'customer_id' THEN 'customers' WHEN 'quote_id' THEN 'quotes'
      WHEN 'change_order_id' THEN 'change_orders' WHEN 'invoice_id' THEN 'invoices' WHEN 'request_id' THEN 'requests'
      WHEN 'document_version_id' THEN 'document_versions' WHEN 'file_id' THEN 'files' END;
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (business_id, %I) REFERENCES %I (business_id, id)',
      r.table_name, r.table_name || '_' || r.column_name || '_fk', r.column_name, parent);
  END LOOP;
  FOR r IN
    SELECT c.table_name FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.column_name = 'business_id'
  LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (business_id) REFERENCES businesses (id)',
      r.table_name, r.table_name || '_business_fk');
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE sessions ADD CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE password_resets ADD CONSTRAINT resets_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE memberships ADD CONSTRAINT memberships_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE businesses ADD CONSTRAINT businesses_logo_fk FOREIGN KEY (id, logo_file_id) REFERENCES files (business_id, id);
--> statement-breakpoint

-- Values the application must never write.
ALTER TABLE payments ADD CONSTRAINT payments_positive CHECK (amount_cents > 0);
--> statement-breakpoint
ALTER TABLE costs ADD CONSTRAINT costs_positive CHECK (amount_cents >= 0);
--> statement-breakpoint
ALTER TABLE jobs ADD CONSTRAINT jobs_progress CHECK (progress BETWEEN 0 AND 100);
--> statement-breakpoint
ALTER TABLE request_items ADD CONSTRAINT request_items_confidence CHECK (confidence BETWEEN 0 AND 100);
--> statement-breakpoint
ALTER TABLE line_items ADD CONSTRAINT line_items_one_parent CHECK (num_nonnulls(quote_id, change_order_id, invoice_id) = 1);
--> statement-breakpoint
ALTER TABLE invoice_sources ADD CONSTRAINT invoice_sources_one CHECK (num_nonnulls(quote_id, change_order_id) = 1);
--> statement-breakpoint
ALTER TABLE appointments ADD CONSTRAINT appointments_order CHECK (ends_at > starts_at);
--> statement-breakpoint

-- Row-level security on every table with a business_id. When a customer link is in use, app.job_id is set too, and
-- a second, restrictive policy narrows every job-scoped table to that one job.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.table_name, bool_or(c.column_name = 'job_id') AS has_job FROM information_schema.columns c
    WHERE c.table_schema = 'public' GROUP BY c.table_name HAVING bool_or(c.column_name = 'business_id')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.table_name);
    IF r.table_name <> 'memberships' THEN
      EXECUTE format('CREATE POLICY tenant ON %I USING (business_id = app_business()) WITH CHECK (business_id = app_business())', r.table_name);
    END IF;
    IF r.has_job THEN
      EXECUTE format('CREATE POLICY one_job ON %I AS RESTRICTIVE USING (app_job() IS NULL OR job_id = app_job()) WITH CHECK (app_job() IS NULL OR job_id = app_job())', r.table_name);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY one_job ON jobs AS RESTRICTIVE USING (app_job() IS NULL OR id = app_job()) WITH CHECK (app_job() IS NULL OR id = app_job());
--> statement-breakpoint
-- A customer link also sees only its own customer's details, and no internal lists at all.
CREATE POLICY own_customer ON customers AS RESTRICTIVE USING (app_job() IS NULL OR id IN (SELECT customer_id FROM jobs));
--> statement-breakpoint
CREATE POLICY staff_only ON workers AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON ai_runs AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON alert_snoozes AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON memberships AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
-- Costs, requests, schedules and private notes are the contractor's own. A customer link can't read them even on its own job.
CREATE POLICY staff_only ON costs AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON requests AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON request_items AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY staff_only ON appointments AS RESTRICTIVE USING (app_job() IS NULL);
--> statement-breakpoint
CREATE POLICY shared_only ON notes AS RESTRICTIVE USING (app_job() IS NULL OR kind = 'update');
--> statement-breakpoint
CREATE POLICY shared_only ON files AS RESTRICTIVE USING (app_job() IS NULL OR (shared AND removed_at IS NULL));
--> statement-breakpoint
CREATE POLICY shared_only ON file_blobs AS RESTRICTIVE USING (app_job() IS NULL OR file_id IN (SELECT id FROM files)) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY own ON memberships USING (business_id = app_business() OR user_id = app_user_id()) WITH CHECK (business_id = app_business());
--> statement-breakpoint
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON businesses USING (id = app_business()) WITH CHECK (id = app_business());
--> statement-breakpoint

-- An approved scope line can't be reworded afterwards, by anyone.
CREATE FUNCTION forbid_locked_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL AND current_user <> (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'scope_items') THEN
    RAISE EXCEPTION 'scope line is part of an approved agreement' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
--> statement-breakpoint
CREATE TRIGGER scope_locked BEFORE UPDATE OR DELETE ON scope_items FOR EACH ROW EXECUTE FUNCTION forbid_locked_scope();
--> statement-breakpoint

-- A decided quote or change order can't be edited or reopened.
CREATE FUNCTION forbid_decided_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'approved' THEN
    RAISE EXCEPTION 'approved documents cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER quotes_decided BEFORE UPDATE ON quotes FOR EACH ROW EXECUTE FUNCTION forbid_decided_edit();
--> statement-breakpoint
CREATE TRIGGER change_orders_decided BEFORE UPDATE ON change_orders FOR EACH ROW EXECUTE FUNCTION forbid_decided_edit();
--> statement-breakpoint

-- Looks up a customer link before any tenant is known. Returns only what is needed to set the tenant.
CREATE FUNCTION resolve_share_link(link uuid)
RETURNS TABLE (business_id uuid, job_id uuid, expires_at timestamptz, revoked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT s.business_id, s.job_id, s.expires_at, s.revoked_at FROM share_links s WHERE s.id = link $$;
--> statement-breakpoint

-- Permanently deletes one business, including append-only history the app itself can't touch.
CREATE FUNCTION purge_business_internal(b uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text; u uuid[];
BEGIN
  SELECT array_agg(user_id) INTO u FROM memberships WHERE business_id = b;
  UPDATE businesses SET logo_file_id = NULL WHERE id = b;
  FOREACH t IN ARRAY ARRAY['approvals','document_versions','share_links','invoice_sources','payments','costs','line_items',
    'request_items','requests','scope_items','invoices','change_orders','quotes','notes','appointments','activity','file_blobs',
    'files','jobs','customers','workers','counters','alert_snoozes','ai_runs','memberships'] LOOP
    EXECUTE format('DELETE FROM %I WHERE business_id = $1', t) USING b;
  END LOOP;
  DELETE FROM businesses WHERE id = b;
  DELETE FROM users WHERE id = ANY(u) AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id);
END $$;
--> statement-breakpoint
CREATE FUNCTION purge_current_business() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_business() IS NULL OR app_job() IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM memberships WHERE business_id = app_business() AND user_id = app_user_id() AND role = 'owner'
  ) THEN RAISE EXCEPTION 'only the owner can delete a business'; END IF;
  PERFORM purge_business_internal(app_business());
END $$;
--> statement-breakpoint
CREATE FUNCTION purge_expired() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b uuid; n integer := 0;
BEGIN
  FOR b IN SELECT id FROM businesses WHERE is_demo AND created_at < now() - interval '24 hours' LOOP
    PERFORM purge_business_internal(b); n := n + 1;
  END LOOP;
  DELETE FROM sessions WHERE expires_at < now();
  DELETE FROM password_resets WHERE expires_at < now() - interval '1 day';
  DELETE FROM rate_limits WHERE window_start < now() - interval '2 days';
  RETURN n;
END $$;
--> statement-breakpoint

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO scopelock_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO scopelock_app;
--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO scopelock_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_business(), app_job(), app_user_id(), forbid_locked_scope(), forbid_decided_edit(),
  resolve_share_link(uuid), purge_current_business(), purge_expired() TO scopelock_app;
--> statement-breakpoint
-- Evidence is append-only: the running application has no permission to alter or remove it.
REVOKE UPDATE, DELETE ON document_versions, approvals, activity FROM scopelock_app;
