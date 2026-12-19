-- JV Fish tenant isolation. Apply only after the API sets app.workspace_id/app.user_id
-- transaction-locally for every tenant-scoped query.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'jv_fish_workspaces','jv_fish_workspace_members','jv_fish_browser_profiles',
    'jv_fish_browser_tasks','jv_fish_browser_events','jv_fish_approvals',
    'jv_fish_memory_records'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

CREATE POLICY jv_fish_workspace_scope ON jv_fish_workspaces
  USING (id::text = current_setting('app.workspace_id', true))
  WITH CHECK (id::text = current_setting('app.workspace_id', true));

CREATE POLICY jv_fish_member_self ON jv_fish_workspace_members
  FOR SELECT
  USING (
    workspace_id::text = current_setting('app.workspace_id', true)
    AND user_id = current_setting('app.user_id', true)
  );

CREATE POLICY jv_fish_profiles_workspace ON jv_fish_browser_profiles
  USING (workspace_id::text = current_setting('app.workspace_id', true))
  WITH CHECK (workspace_id::text = current_setting('app.workspace_id', true));

CREATE POLICY jv_fish_tasks_workspace ON jv_fish_browser_tasks
  USING (workspace_id::text = current_setting('app.workspace_id', true))
  WITH CHECK (workspace_id::text = current_setting('app.workspace_id', true));

CREATE POLICY jv_fish_events_workspace ON jv_fish_browser_events
  USING (workspace_id::text = current_setting('app.workspace_id', true))
  WITH CHECK (workspace_id::text = current_setting('app.workspace_id', true));

CREATE POLICY jv_fish_approvals_workspace ON jv_fish_approvals
  USING (workspace_id::text = current_setting('app.workspace_id', true))
  WITH CHECK (workspace_id::text = current_setting('app.workspace_id', true));

CREATE POLICY jv_fish_memory_owner ON jv_fish_memory_records
  USING (
    workspace_id::text = current_setting('app.workspace_id', true)
    AND owner_user_id = current_setting('app.user_id', true)
  )
  WITH CHECK (
    workspace_id::text = current_setting('app.workspace_id', true)
    AND owner_user_id = current_setting('app.user_id', true)
  );

-- The nonce replay ledger is intentionally global and stores only SHA-256 nonce hashes.
