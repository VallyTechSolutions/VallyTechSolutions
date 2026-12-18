-- VallyTech Cloud two-customer RLS isolation test
-- Run ONLY against a disposable/local Supabase test database as a database
-- administrator. This transaction inserts temporary auth users and fixtures,
-- impersonates each user using the authenticated role, then rolls everything
-- back. Never run against a database containing real customer data.
--
-- Prerequisite: the public schema and RLS policies from Cloud migrations.
-- Expected: every assertion passes; any failed assertion raises an exception.

begin;

do $$
declare
  user_a uuid := gen_random_uuid();
  user_b uuid := gen_random_uuid();
  folder_a uuid := gen_random_uuid();
  folder_b uuid := gen_random_uuid();
  file_a uuid := gen_random_uuid();
  file_b uuid := gen_random_uuid();
  visible_count integer;
begin
  -- Create disposable Auth identities. These are not usable login accounts.
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (user_a, 'authenticated', 'authenticated',
     'rls-test-a-' || user_a || '@example.invalid', 'not-a-login-password',
     now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (user_b, 'authenticated', 'authenticated',
     'rls-test-b-' || user_b || '@example.invalid', 'not-a-login-password',
     now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

  insert into public.folders(id, owner_id, name)
  values (folder_a, user_a, 'A private test folder'),
         (folder_b, user_b, 'B private test folder');

  insert into public.files(id, owner_id, folder_id, name, storage_path, mime_type, size_bytes)
  values (file_a, user_a, folder_a, 'a-private.txt', user_a::text || '/' || file_a::text || '/a-private.txt', 'text/plain', 1),
         (file_b, user_b, folder_b, 'b-private.txt', user_b::text || '/' || file_b::text || '/b-private.txt', 'text/plain', 1);

  insert into public.file_versions(owner_id, file_id, version_number, storage_path, size_bytes, created_by)
  values (user_a, file_a, 1, user_a::text || '/' || file_a::text || '/v1.txt', 1, user_a),
         (user_b, file_b, 1, user_b::text || '/' || file_b::text || '/v1.txt', 1, user_b);

  -- Customer A can see only A's private records.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a, 'role', 'authenticated')::text, true);

  select count(*) into visible_count from public.folders;
  if visible_count <> 1 then raise exception 'FAIL: customer A sees % folders, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.files;
  if visible_count <> 1 then raise exception 'FAIL: customer A sees % files, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.file_versions;
  if visible_count <> 1 then raise exception 'FAIL: customer A sees % versions, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.files where id = file_b;
  if visible_count <> 0 then raise exception 'FAIL: customer A can read customer B file'; end if;
  update public.files set name = 'unauthorized-change.txt' where id = file_b;
  get diagnostics visible_count = row_count;
  if visible_count <> 0 then raise exception 'FAIL: customer A changed customer B file'; end if;
  delete from public.files where id = file_b;
  get diagnostics visible_count = row_count;
  if visible_count <> 0 then raise exception 'FAIL: customer A deleted customer B file'; end if;
  select count(*) into visible_count from public.folders where id = folder_b;
  if visible_count <> 0 then raise exception 'FAIL: customer A can read customer B folder'; end if;
  perform set_config('role', 'postgres', true);

  -- Customer B can see only B's private records.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b, 'role', 'authenticated')::text, true);

  select count(*) into visible_count from public.folders;
  if visible_count <> 1 then raise exception 'FAIL: customer B sees % folders, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.files;
  if visible_count <> 1 then raise exception 'FAIL: customer B sees % files, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.file_versions;
  if visible_count <> 1 then raise exception 'FAIL: customer B sees % versions, expected exactly 1', visible_count; end if;
  select count(*) into visible_count from public.files where id = file_a;
  if visible_count <> 0 then raise exception 'FAIL: customer B can read customer A file'; end if;
  update public.files set name = 'unauthorized-change.txt' where id = file_a;
  get diagnostics visible_count = row_count;
  if visible_count <> 0 then raise exception 'FAIL: customer B changed customer A file'; end if;
  delete from public.files where id = file_a;
  get diagnostics visible_count = row_count;
  if visible_count <> 0 then raise exception 'FAIL: customer B deleted customer A file'; end if;
  select count(*) into visible_count from public.folders where id = folder_a;
  if visible_count <> 0 then raise exception 'FAIL: customer B can read customer A folder'; end if;
  reset role;

  raise notice 'PASS: unshared folder, file and version records are isolated in both directions.';
end $$;

rollback;
