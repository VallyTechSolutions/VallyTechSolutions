-- Enforce a 1 GiB private Storage allowance per Cloud customer.
-- The transaction-scoped advisory lock serializes each customer's upload checks,
-- preventing concurrent uploads from both passing against the same old usage total.

create or replace function public.vallytech_storage_usage_bytes(exclude_object_id uuid default null)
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

revoke all on function public.vallytech_storage_usage_bytes(uuid) from public;
grant execute on function public.vallytech_storage_usage_bytes(uuid) to authenticated;

drop policy if exists vt_storage_insert_own on storage.objects;
create policy vt_storage_insert_own
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vallytech-customer-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.vallytech_storage_usage_bytes(id)
      + case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint
          else 0
        end
      <= 1073741824
);

-- Direct Storage upserts must obey the same quota as new uploads.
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
  and public.vallytech_storage_usage_bytes(id)
      + case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint
          else 0
        end
      <= 1073741824
);

-- Until editor workflows are implemented, only viewer grants are accepted.
drop policy if exists file_shares_insert_owner on public.file_shares;
create policy file_shares_insert_owner
on public.file_shares
for insert
to authenticated
with check (
  owner_id = (select auth.uid())
  and permission = 'viewer'
  and exists (
    select 1 from public.files f
    where f.id = file_shares.file_id and f.owner_id = (select auth.uid())
  )
);

drop policy if exists file_shares_update_owner on public.file_shares;
create policy file_shares_update_owner
on public.file_shares
for update
to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and permission = 'viewer'
  and exists (
    select 1 from public.files f
    where f.id = file_shares.file_id and f.owner_id = (select auth.uid())
  )
);

drop policy if exists vt_storage_update_shared_editor on storage.objects;
