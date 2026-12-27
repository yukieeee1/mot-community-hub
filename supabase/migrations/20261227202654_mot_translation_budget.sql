-- Separate from member data. Only the authenticated Edge handler holds the
-- service credential. Never trust a browser's claimed role, usage or cache key.
create table mot_private.translator_usage (
  day date primary key,
  units integer not null check (units >= 0)
);
create table mot_private.translator_cache (
  digest text primary key,
  ticket uuid,
  touched timestamptz not null,
  result jsonb
);
create index translator_cache_age on mot_private.translator_cache(touched);
alter table mot_private.translator_usage enable row level security;
alter table mot_private.translator_cache enable row level security;
revoke all on mot_private.translator_usage, mot_private.translator_cache from public, anon, authenticated;

create function public.mot_claim_translation(p_digest text, p_units integer, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  cached mot_private.translator_cache;
  claim uuid := gen_random_uuid();
begin
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_units is null
     or p_units not between 1 and 15120 or p_force is null then
    raise exception 'bad translation request';
  end if;
  -- Serialize only the short reservation, never the external request.
  perform pg_advisory_xact_lock(139821, 7719);
  delete from mot_private.translator_cache where touched < now() - interval '7 days';
  select * into cached from mot_private.translator_cache where digest = p_digest;
  if cached.ticket is not null and cached.touched > now() - interval '60 seconds' then
    return '{"status":"busy"}';
  end if;
  if cached.result is not null and not p_force then
    return jsonb_build_object('status','cached','translation',cached.result);
  end if;

  -- Count today and 31 preceding UTC dates to cover any billing-month start.
  -- No refunds on upstream errors/timeouts, which may still be billable.
  delete from mot_private.translator_usage where day < today - 31;
  if (select coalesce(sum(units),0) from mot_private.translator_usage) + p_units > 1900000 then
    return '{"status":"quota"}';
  end if;
  insert into mot_private.translator_usage as u values(today,p_units)
    on conflict(day) do update set units = u.units + excluded.units;
  insert into mot_private.translator_cache(digest,ticket,touched) values(p_digest,claim,now())
    on conflict(digest) do update set ticket = excluded.ticket, touched = excluded.touched;
  return jsonb_build_object('status','claimed','ticket',claim);
end
$$;

create function public.mot_finish_translation(p_digest text, p_ticket uuid, p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update mot_private.translator_cache
    set ticket = null, result = coalesce(p_result,result), touched = now()
    where digest = p_digest and ticket = p_ticket;
  return found;
end
$$;
revoke all on function public.mot_claim_translation(text,integer,boolean),
  public.mot_finish_translation(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.mot_claim_translation(text,integer,boolean),
  public.mot_finish_translation(text,uuid,jsonb) to service_role;
