# VallyTech Cloud backup and recovery runbook

**Status: customer-scoped browser recovery controls are live; a real export/restore round trip and platform-wide database and Storage backup/restore remain unverified.**

Project: `vallytech-cloud` (`ygwukwgwejjbfajtkjix`)  
Bucket: `vallytech-customer-files` (private)  
Plan: Supabase Free. Do not assume platform-managed daily database backups are available.

## What must be backed up

A complete recovery set contains all of the following:

1. PostgreSQL roles, schema, policies, functions, triggers and data (including Auth records and Storage metadata).
2. The actual objects in the private `vallytech-customer-files` bucket. A database dump alone does **not** contain the file bytes.
3. A record of project configuration that is not in the database: Edge Function source and secrets, Auth URL/SMTP settings, bucket settings and API configuration. Never put secret values in this repository or in an unencrypted backup.

Supabase explicitly states that Free projects should regularly export database data and keep off-site backups, and that Storage objects are not included in database backups:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/storage/management/download-objects

## Customer workspace recovery controls

The Cloud workspace includes a customer-scoped recovery export/import control. It uses the signed-in Supabase session and existing RLS/Storage policies; the export includes only folders, files and saved versions owned by that account. Files explicitly shared with the account are excluded. The ZIP contains a manifest and the file bytes. Restore creates new copies and does not overwrite existing workspace files.

This browser recovery package is a convenience for an individual customer. It is **not** a database backup, does not include Auth users, RLS policies, Edge Functions, project settings, or every customer's files, and is not a substitute for the platform backup procedure below. The current implementation has a 50 MiB per-file upload/restore limit and a 500 MiB total export limit. Store packages securely because they contain customer documents.

## Backup procedure (owner-operated, no paid service required)

Run from a trusted computer with Docker and the Supabase CLI installed. Use a secure password manager for credentials. Never paste database passwords, access tokens, or service-role keys into chat, GitHub issues, source files, or shell history.

1. In Supabase Dashboard, open **Project → Connect** and copy the database connection string. Keep it in a temporary environment variable, not in a committed file.
2. Export roles, schema and data separately using the Supabase CLI (not raw `pg_dump`, which can include Supabase internal schemas):

```sh
umask 077
BACKUP_DIR="$HOME/vallytech-cloud-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
cd "$BACKUP_DIR"
supabase db dump --db-url "$SUPABASE_DB_URL" -f roles.sql --role-only
supabase db dump --db-url "$SUPABASE_DB_URL" -f schema.sql
supabase db dump --db-url "$SUPABASE_DB_URL" -f data.sql --use-copy --data-only
```

Set `SUPABASE_DB_URL` only in the current shell session from the password manager. Do not save it in a script or repository.

3. Download **every object** in the private bucket `vallytech-customer-files` using Supabase Dashboard → Storage or the Supabase Storage CLI. Preserve the complete object paths (the user UUID / file UUID / object name hierarchy). Compare the downloaded object count and total bytes against the Storage bucket listing before marking the backup complete.
4. Save a configuration inventory alongside the backup: project ref and region, bucket name/privacy/50 MiB limit, migration list, Edge Function source/version, Auth Site URL and allowed redirect URLs, and required secret *names*. Do not include secret values.
5. Generate a SHA-256 manifest after the SQL dumps and Storage download are complete:

```sh
find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
sha256sum -c SHA256SUMS
```

6. Create an encrypted archive before it leaves the trusted computer. With age installed and the owner's public recipient key available:

```sh
cd ..
tar -czf - "$(basename "$BACKUP_DIR")" | age -r "$AGE_RECIPIENT" -o "$(basename "$BACKUP_DIR").tar.gz.age"
```

Keep the age private identity key separately from the encrypted archive. Keep at least one encrypted copy on an owner-controlled external drive or other independent storage location. Do not use this public GitHub repository as a customer backup destination.

7. Keep at least two dated backup sets on separate physical media/locations. Record backup date, object count, byte total and checksum verification.

A backup is **not complete** if it contains only the SQL dumps, or if Storage objects are missing, or if it is not encrypted and stored separately from the project.

## Recovery procedure

1. Stop customer uploads and announce a maintenance window. Do not restore over the live project as a first test.
2. Decrypt a copy of the backup on a trusted computer and verify all checksums before using it.
3. Restore the database into a separate, isolated recovery project or local Supabase environment. Restore roles, schema and data in the order prescribed by the Supabase backup/restore guide. Do not create a paid project without the owner's approval.
4. Recreate bucket configuration and restore all objects to the same bucket and exact object paths. Database metadata without its corresponding object bytes is not a successful recovery.
5. Re-deploy Edge Functions from reviewed source and reconfigure secrets in the Supabase dashboard. Reapply Auth URL configuration and email settings from the configuration inventory. Never restore secrets from a plaintext file.
6. Verify table row counts, Auth user count, RLS policies, bucket privacy, object count, total object bytes, and checksums. Sign in with two dedicated test accounts and test private file access in both directions.
7. Download and open representative restored files; verify folder and version metadata matches the restored objects.
8. Only after the owner approves the recovery and the tests pass should any production cutover be considered. Record the recovery point and any data loss.

Official restore guidance: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

## Recovery acceptance checklist

- [ ] SQL exports exist for roles, schema and data.
- [ ] Private Storage object bytes are exported separately.
- [ ] Encrypted off-site copy exists and its key is held separately.
- [ ] Checksums validate.
- [ ] Restore completed in an isolated environment.
- [ ] RLS and two-account isolation checks pass after restore.
- [ ] Sample files download and open; versions are intact.
- [ ] Recovery time and recovery point are recorded.

**Current truth:** customer-scoped browser export/import controls are implemented in the proposed release, but an actual package export and restore have not yet been exercised. No platform-wide backup schedule, database dump, complete Storage object backup, encrypted off-site copy, or successful isolated platform restore has been configured or verified. Do not accept broad customer onboarding until the platform recovery checklist has been executed and a restore has passed. Do not accept customer files until this runbook has been executed and a restore has passed.
