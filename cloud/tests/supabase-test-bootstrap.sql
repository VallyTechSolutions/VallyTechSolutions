-- Disposable PostgreSQL fixture approximating the Supabase Auth, Storage and RLS
-- surfaces used by VallyTech Cloud. Runs only inside the ephemeral GitHub Actions
-- PostgreSQL service; never connect this fixture to a production project.

create extension if not exists pgcrypto;
create role authenticated nologin;
create role anon nologin;

create schema auth;
create schema storage;

create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select case
    when array_length(string_to_array(name, '/'), 1) > 1
      then (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
    else array[]::text[]
  end;
$$;

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  parent_id uuid references public.folders(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  checksum_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,id)
);

create table public.file_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  file_id uuid not null references public.files(id) on delete cascade,
  version_number integer not null,
  storage_path text not null,
  size_bytes bigint,
  checksum_sha256 text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(file_id, version_number)
);

create table public.file_shares (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  shared_with_user_id uuid not null references auth.users(id) on delete cascade,
  permission text not null check(permission in ('viewer','editor')),
  created_at timestamptz not null default now(),
  constraint file_shares_file_owner_fk foreign key(owner_id,file_id) references public.files(owner_id,id) on delete cascade,
  constraint file_shares_not_self check(owner_id <> shared_with_user_id),
  constraint file_shares_unique_recipient unique(file_id,shared_with_user_id)
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null,
  owner_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.file_versions enable row level security;
alter table public.file_shares enable row level security;
alter table storage.objects enable row level security;

create policy folders_select_own on public.folders for select to authenticated
using(owner_id = (select auth.uid()));
create policy folders_insert_own on public.folders for insert to authenticated
with check(owner_id = (select auth.uid()) and (parent_id is null or exists(select 1 from public.folders p where p.id=folders.parent_id and p.owner_id=(select auth.uid()))));
create policy folders_update_own on public.folders for update to authenticated
using(owner_id = (select auth.uid()))
with check(owner_id = (select auth.uid()) and (parent_id is null or exists(select 1 from public.folders p where p.id=folders.parent_id and p.owner_id=(select auth.uid()))));
create policy folders_delete_own on public.folders for delete to authenticated
using(owner_id = (select auth.uid()));

create policy files_select_owner_or_shared on public.files for select to authenticated
using(owner_id = (select auth.uid()) or exists(select 1 from public.file_shares s where s.file_id=files.id and s.owner_id=files.owner_id and s.shared_with_user_id=(select auth.uid())));
create policy files_insert_own on public.files for insert to authenticated
with check(owner_id = (select auth.uid()) and (folder_id is null or exists(select 1 from public.folders f where f.id=files.folder_id and f.owner_id=(select auth.uid()))) and split_part(storage_path,'/',1)=(select auth.uid())::text);
create policy files_update_own on public.files for update to authenticated
using(owner_id = (select auth.uid()))
with check(owner_id = (select auth.uid()) and (folder_id is null or exists(select 1 from public.folders f where f.id=files.folder_id and f.owner_id=(select auth.uid()))) and split_part(storage_path,'/',1)=(select auth.uid())::text);
create policy files_delete_own on public.files for delete to authenticated
using(owner_id = (select auth.uid()));

create policy file_versions_select_owner on public.file_versions for select to authenticated
using(owner_id = (select auth.uid()));
create policy file_versions_insert_owner on public.file_versions for insert to authenticated
with check(owner_id = (select auth.uid()) and created_by=(select auth.uid()) and exists(select 1 from public.files f where f.id=file_versions.file_id and f.owner_id=(select auth.uid())));
create policy file_versions_delete_owner on public.file_versions for delete to authenticated
using(owner_id = (select auth.uid()));

create policy file_shares_select_participant on public.file_shares for select to authenticated
using(owner_id=(select auth.uid()) or shared_with_user_id=(select auth.uid()));
create policy file_shares_insert_owner on public.file_shares for insert to authenticated
with check(owner_id=(select auth.uid()) and exists(select 1 from public.files f where f.id=file_shares.file_id and f.owner_id=(select auth.uid())));
create policy file_shares_update_owner on public.file_shares for update to authenticated
using(owner_id=(select auth.uid()))
with check(owner_id=(select auth.uid()) and exists(select 1 from public.files f where f.id=file_shares.file_id and f.owner_id=(select auth.uid())));
create policy file_shares_delete_owner on public.file_shares for delete to authenticated
using(owner_id=(select auth.uid()));

create policy vt_storage_select_own on storage.objects for select to authenticated
using(bucket_id='vallytech-customer-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy vt_storage_insert_own on storage.objects for insert to authenticated
with check(bucket_id='vallytech-customer-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy vt_storage_update_own on storage.objects for update to authenticated
using(bucket_id='vallytech-customer-files' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check(bucket_id='vallytech-customer-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy vt_storage_delete_own on storage.objects for delete to authenticated
using(bucket_id='vallytech-customer-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy vt_storage_update_shared_editor on storage.objects for update to authenticated
using(false) with check(false);

grant usage on schema public, auth, storage to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function storage.foldername(text) to authenticated;
grant select, insert, update, delete on public.folders, public.files, public.file_versions, public.file_shares to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
