const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Cloud sharing requires verified ownership and confirmed recipients", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../supabase/functions/share-file/index.ts"), "utf8");
  assert.match(source, /auth\.getUser\(token\)/);
  assert.match(source, /user\.email_confirmed_at/);
  assert.match(source, /eq\("owner_id", user\.id\)/);
  assert.match(source, /candidate\.email_confirmed_at/);
  assert.match(source, /permission: "viewer"/);
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(source, /Access-Control-Allow-Origin["']?\s*:\s*["']\*["']/);
});

test("Cloud storage quota is checked by Storage RLS and serialized per customer", () => {
  const migration = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/20261218145000_add_customer_sharing_and_storage_quota.sql"), "utf8");
  assert.match(migration, /security definer/i);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /1073741824/);
  assert.match(migration, /create policy vt_storage_insert_own/i);
  assert.match(migration, /create policy vt_storage_update_own/i);
  assert.match(migration, /file_shares_insert_owner/i);
  assert.match(migration, /permission = 'viewer'/i);
  assert.match(migration, /storage\.objects/i);
  assert.match(migration, /grant execute .*authenticated/i);
});

test("the public quota RPC is invoker-only and delegates to a private helper", () => {
  const hardening = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/20261218150000_harden_storage_quota_rpc.sql"), "utf8");
  assert.match(hardening, /create schema if not exists private/i);
  assert.match(hardening, /private\.vallytech_storage_usage_bytes/);
  assert.match(hardening, /public\.vallytech_storage_usage_bytes\(\)[\s\S]*?security invoker/i);
  assert.match(hardening, /drop function if exists public\.vallytech_storage_usage_bytes\(uuid\)/i);
});
