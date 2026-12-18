-- Enforce a 1 GiB private Storage allowance per Cloud customer.
-- The transaction-scoped advisory lock serializes each customer's upload checks,
-- preventing concurrent uploads from both passing against the same old usage total.

create or replace function public.vallytech_storage_usage_bytes()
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
    and (storage.foldername(objects.name))[1] = customer_id::text;

  return used_bytes;
end;
$$;

revoke all on function public.vallytech_storage_usage_bytes() from public;
grant execute on function public.vallytech_storage_usage_bytes() to authenticated;

drop policy if exists vt_storage_insert_own on storage.objects;
create policy vt_storage_insert_own
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vallytech-customer-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.vallytech_storage_usage_bytes()
      + case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint
          else 0
        end
      <= 1073741824
);
