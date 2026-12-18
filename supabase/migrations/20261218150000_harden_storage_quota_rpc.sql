-- Keep the quota-checking SECURITY DEFINER helper outside PostgREST's exposed schemas.
-- The public RPC wrapper is SECURITY INVOKER; the private helper is callable by
-- authenticated users only because Storage RLS and the workspace usage display need it.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;

create or replace function private.vallytech_storage_usage_bytes(exclude_object_id uuid default null)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, auth, storage, public
as $$
declare
  customer_id uuid := auth.uid();
  used_bytes bigint;
begin
  if customer_id is null then
    raise exception 'A signed-in customer is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(customer_id::text, 0));

  select coalesce(sum(
    case
      when coalesce(objects.metadata ->> 'size', '') ~ '^[0-9]+$'
        then (objects.metadata ->> 'size')::bigint
      else 0
    end
  ), 0)
  into used_bytes
  from storage.objects as objects
  where objects.bucket_id = 'vallytech-customer-files'
    and (storage.foldername(objects.name))[1] = customer_id::text
    and (exclude_object_id is null or objects.id <> exclude_object_id);

  return used_bytes;
end;
$$;

revoke all on function private.vallytech_storage_usage_bytes(uuid) from public;
grant execute on function private.vallytech_storage_usage_bytes(uuid) to authenticated;

drop policy if exists vt_storage_insert_own on storage.objects;
create policy vt_storage_insert_own
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vallytech-customer-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and private.vallytech_storage_usage_bytes(id)
      + case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint
          else 0
        end
      <= 1073741824
);

drop policy if exists vt_storage_update_own on storage.objects;
create policy vt_storage_update_own
on storage.objects
for update
to authenticated
using (
  bucket_id = 'vallytech-customer-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'vallytech-customer-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and private.vallytech_storage_usage_bytes(id)
      + case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint
          else 0
        end
      <= 1073741824
);

-- Retain the client-side usage read without exposing a SECURITY DEFINER endpoint.
create or replace function public.vallytech_storage_usage_bytes()
returns bigint
language sql
security invoker
set search_path = pg_catalog, private
as $$
  select private.vallytech_storage_usage_bytes(null::uuid);
$$;

revoke all on function public.vallytech_storage_usage_bytes() from public;
grant execute on function public.vallytech_storage_usage_bytes() to authenticated;

drop function if exists public.vallytech_storage_usage_bytes(uuid);
