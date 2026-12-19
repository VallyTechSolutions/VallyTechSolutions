CREATE ROLE jv_fish_runtime NOLOGIN NOBYPASSRLS;
GRANT jv_fish_runtime TO jv_fish_app;
GRANT SELECT ON jv_fish_workspaces, jv_fish_workspace_members TO jv_fish_runtime;
GRANT SELECT, INSERT, UPDATE ON jv_fish_browser_profiles, jv_fish_browser_tasks, jv_fish_memory_records TO jv_fish_runtime;
GRANT SELECT, INSERT ON jv_fish_browser_events, jv_fish_approvals TO jv_fish_runtime;
GRANT INSERT, DELETE ON jv_fish_identity_nonces TO jv_fish_runtime;
GRANT USAGE, SELECT ON SEQUENCE jv_fish_browser_events_id_seq TO jv_fish_runtime;

ALTER TABLE jv_fish_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_workspace_members FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_browser_events FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_memory_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE jv_fish_memory_records FORCE ROW LEVEL SECURITY;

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
