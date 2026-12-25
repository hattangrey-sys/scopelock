-- The contractor's replies are shown on the customer's page. Every other note stays private.
DROP POLICY shared_only ON notes;
--> statement-breakpoint
CREATE POLICY shared_only ON notes AS RESTRICTIVE USING (app_job() IS NULL OR kind IN ('update', 'reply'));
