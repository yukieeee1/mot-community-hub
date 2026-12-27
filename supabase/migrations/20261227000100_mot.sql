-- Run as the Supabase project owner. Expose only public in the Data API.
-- No client, including a signed-in admin, has table access.
begin;
create schema mot_private;
revoke all on schema mot_private from public, anon, authenticated;

create table mot_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('R4','R5'))
);
create table mot_private.polls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) <= 5000),
  lang text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  published boolean not null default false,
  closed_at timestamptz,
  anonymous boolean not null,
  strict boolean not null,
  allow_change boolean not null,
  max_choices smallint not null check (max_choices between 1 and 12),
  results text not null check (results in ('live','closed','private')),
  visibility text not null check (visibility in ('listed','link','admins'))
);
create table mot_private.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references mot_private.polls on delete cascade,
  position smallint not null check (position between 1 and 12),
  label text not null check (length(label) between 1 and 200),
  unique (poll_id, position),
  unique (poll_id, id)
);
create table mot_private.vote_codes (
  poll_id uuid not null references mot_private.polls on delete cascade,
  code_hash bytea not null,
  primary key (poll_id, code_hash)
);
-- A browser session has a distinct pseudonym per poll. The code is consumed by
-- the ballot itself, not by a separate, race-prone "mark as used" request.
create table mot_private.votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references mot_private.polls on delete cascade,
  voter_key bytea not null,
  code_hash bytea,
  nickname text check (length(nickname) between 1 and 64),
  unique (poll_id, id),
  unique (poll_id, voter_key),
  unique (poll_id, code_hash),
  foreign key (poll_id, code_hash) references mot_private.vote_codes(poll_id, code_hash)
);
create table mot_private.vote_choices (
  poll_id uuid not null,
  vote_id uuid not null,
  option_id uuid not null,
  primary key (poll_id, vote_id, option_id),
  foreign key (poll_id, vote_id) references mot_private.votes(poll_id, id) on delete cascade,
  foreign key (poll_id, option_id) references mot_private.poll_options(poll_id, id) on delete cascade
);
create index votes_by_option on mot_private.vote_choices(poll_id, option_id);

-- No account ID, pseudonym, user agent, IP, or device data on feedback.
create table mot_private.mail (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text not null check (category in ('leadership','rules','events','conflict','strategy','future','other')),
  title text not null check (length(title) <= 160),
  body text not null check (length(body) between 1 and 5000),
  urgency text not null check (urgency in ('','low','normal','high')),
  nickname text not null check (length(nickname) <= 64),
  status text not null default 'unread' check (status in ('unread','review','progress','resolved','archived')),
  notes text not null default '' check (length(notes) <= 5000)
);
create table mot_private.announcements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 5000),
  lang text not null
);
create table mot_private.translations (
  poll_id uuid references mot_private.polls on delete cascade,
  notice_id uuid references mot_private.announcements on delete cascade,
  check (num_nonnulls(poll_id, notice_id) = 1),
  lang text not null,
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) <= 5000),
  options text[],
  unique (poll_id, lang),
  unique (notice_id, lang)
);
create table mot_private.audit (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  actor text not null,
  action text not null,
  target uuid
);
create index recent_audit on mot_private.audit(created_at desc);
create table mot_private.limits (
  bucket bytea primary key,
  expires_at timestamptz not null,
  hits integer not null
);
create index limits_expiry on mot_private.limits(expires_at);

-- Default-deny RLS, including authenticated administrators. Only the owner of
-- the narrowly scoped SECURITY DEFINER entry points below can bypass it.
alter table mot_private.admins enable row level security;
alter table mot_private.polls enable row level security;
alter table mot_private.poll_options enable row level security;
alter table mot_private.vote_codes enable row level security;
alter table mot_private.votes enable row level security;
alter table mot_private.vote_choices enable row level security;
alter table mot_private.mail enable row level security;
alter table mot_private.announcements enable row level security;
alter table mot_private.translations enable row level security;
alter table mot_private.audit enable row level security;
alter table mot_private.limits enable row level security;
revoke all on all tables in schema mot_private from public, anon, authenticated;

-- A fresh role lookup makes revocation independent of JWT expiry.
create function mot_private.me() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.user_id, 'email', u.email, 'role', a.role)
  from mot_private.admins a join auth.users u on a.user_id = u.id
  where u.id = auth.uid() and u.email_confirmed_at is not null
    and not u.is_anonymous and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now())
$$;

create function mot_private.check_admin(super_only boolean default false) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  manager jsonb := mot_private.me();
begin
  if manager is null or (super_only and manager->>'role' <> 'R5') then
    raise exception 'FORBIDDEN';
  end if;
  return manager;
end
$$;

create function mot_private.log_action(event text, target_id uuid) returns void
language sql set search_path = '' as $$
  insert into mot_private.audit(actor, action, target)
  values (mot_private.check_admin()->>'email', event, target_id);
$$;

-- Per-session fixed-duration buckets, kept separate from all mail and votes.
-- Expired counters are removed on subsequent submissions.
create function mot_private.throttle(scope text, max_hits integer, duration interval) returns void
language plpgsql set search_path = '' as $$
declare
  total integer;
begin
  if auth.uid() is null then raise exception 'FORBIDDEN'; end if;
  delete from mot_private.limits where expires_at <= statement_timestamp();
  insert into mot_private.limits as l(bucket, expires_at, hits)
    values (sha256(uuid_send(auth.uid()) || convert_to(scope, 'UTF8')), statement_timestamp() + duration, 1)
  on conflict (bucket) do update set hits = l.hits + 1
  returning hits into total;
  if total > max_hits then raise exception 'RATE_LIMIT'; end if;
end
$$;

create function mot_private.poll_status(p mot_private.polls, at_time timestamptz) returns text
language sql immutable set search_path = '' as $$
  select case
    when not p.published then 'draft'
    when p.closed_at is not null or p.ends_at <= at_time then 'closed'
    when p.starts_at > at_time then 'upcoming'
    else 'active' end
$$;

create function mot_private.voter_key(p_id uuid) returns bytea
language sql stable set search_path = '' as $$
  select sha256(uuid_send(p_id) || uuid_send(auth.uid()))
$$;

-- Validate all required fields rather than relying on NULL-sensitive comparisons.
create function mot_private.require(ok boolean) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if ok is not true then raise exception 'INVALID_INPUT'; end if;
end
$$;

create function mot_private.field(data jsonb, key text, max_len integer, required boolean default true)
returns text language plpgsql immutable set search_path = '' as $$
declare
  value text := regexp_replace(data->>key, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  perform mot_private.require(jsonb_typeof(data->key) = 'string'
    and length(value) <= max_len and (not required or length(value) > 0));
  return value;
end
$$;

create function mot_private.valid_lang(lang text) returns boolean
language sql immutable set search_path = '' as $$
  select lang in ('en','zh-CN','zh-TW','ja','ko','ru','id','ms','th','es','pt','vi','ar','fr','de','tr','fil')
$$;

create function mot_private.options(data jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  labels text[];
begin
  perform mot_private.require(jsonb_typeof(data->'options') = 'array');
  perform mot_private.require(jsonb_array_length(data->'options') between 2 and 12);
  select array_agg(mot_private.field(jsonb_build_object('v', item), 'v', 200) order by pos)
    into labels from jsonb_array_elements(data->'options') with ordinality as x(item, pos);
  perform mot_private.require(cardinality(labels) = (select count(distinct label) from unnest(labels) label));
  return labels;
end
$$;

create function mot_private.set_translations(
  data jsonb, poll uuid, notice uuid, option_count integer, needs_body boolean
) returns void language plpgsql set search_path = '' as $$
declare
  locale text;
  content jsonb;
  labels text[];
begin
  perform mot_private.require(jsonb_typeof(data->'translations') = 'object');
  delete from mot_private.translations where poll_id = poll or notice_id = notice;
  for locale, content in select key, value from jsonb_each(data->'translations') loop
    perform mot_private.require(mot_private.valid_lang(locale) and locale <> (data->>'lang'));
    if poll is not null then
      labels := mot_private.options(content);
      perform mot_private.require(cardinality(labels) = option_count);
    end if;
    insert into mot_private.translations(poll_id, notice_id, lang, title, body, options)
    values (poll, notice, locale, mot_private.field(content, 'title', 160),
      mot_private.field(content, 'body', 5000, needs_body), labels);
  end loop;
end
$$;

create function mot_private.get_translations(poll uuid, notice uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(t.lang, jsonb_strip_nulls(
    jsonb_build_object('title', t.title, 'body', t.body, 'options', t.options))), '{}')
  from mot_private.translations t where t.poll_id = poll or t.notice_id = notice
$$;

-- Explicit projection. The privileged flags are supplied only by SQL wrappers,
-- never by the browser. No raw identities or codes leave the private schema.
create function mot_private.read_poll(p mot_private.polls, as_admin boolean, detail boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  state text := mot_private.poll_status(p, statement_timestamp());
  show_votes boolean := as_admin or p.results = 'live' or (state = 'closed' and p.results = 'closed');
  options_json jsonb;
  own_ballot mot_private.votes;
  result jsonb;
begin
  select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label,
      'votes', case when show_votes then (
        select count(*) from mot_private.vote_choices c where c.poll_id = p.id and c.option_id = o.id
      ) end) order by o.position)
    into options_json from mot_private.poll_options o where o.poll_id = p.id;

  if auth.uid() is not null then
    select * into own_ballot from mot_private.votes v
      where v.poll_id = p.id and v.voter_key = mot_private.voter_key(p.id);
  end if;

  result := jsonb_build_object(
    'id', p.id, 'created_at', p.created_at, 'title', p.title, 'body', p.body, 'lang', p.lang,
    'starts_at', p.starts_at, 'ends_at', coalesce(p.closed_at, p.ends_at), 'status', state,
    'anonymous', p.anonymous, 'strict', p.strict, 'allow_change', p.allow_change,
    'results', p.results, 'visibility', p.visibility, 'max_choices', p.max_choices,
    'participants', (select count(*) from mot_private.votes v where v.poll_id = p.id),
    'translations', mot_private.get_translations(p.id, null),
    'options', options_json,
    'my_name', own_ballot.nickname,
    'my_choices', array(select c.option_id from mot_private.vote_choices c
      where c.poll_id = p.id and c.vote_id = own_ballot.id)
  );
  if as_admin and detail and not p.anonymous then
    result := result || jsonb_build_object('ballots', array(
      select jsonb_build_object('nickname', v.nickname, 'choices', array(
        select c.option_id from mot_private.vote_choices c where c.poll_id = p.id and c.vote_id = v.id
      )) from mot_private.votes v where v.poll_id = p.id order by v.nickname, v.id
    ));
  end if;
  return result;
end
$$;

create function public.list_polls() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(mot_private.read_poll(p, false, false) order by p.created_at desc), '[]')
    from mot_private.polls p where p.published and p.visibility = 'listed'
$$;

create function public.get_poll(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p mot_private.polls;
begin
  select * into p from mot_private.polls where id = p_id and published;
  if not found or (p.visibility = 'admins' and mot_private.me() is null) then
    raise exception 'NOT_FOUND';
  end if;
  return mot_private.read_poll(p, false, true);
end
$$;

create function public.admin_polls() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform mot_private.check_admin();
  return (select coalesce(jsonb_agg(mot_private.read_poll(p, true, false) order by p.created_at desc), '[]')
    from mot_private.polls p);
end
$$;

create function public.admin_poll(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p mot_private.polls;
begin
  perform mot_private.check_admin();
  select * into p from mot_private.polls where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  return mot_private.read_poll(p, true, true);
end
$$;

create function public.save_poll(p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  poll_id_out uuid := coalesce(p_id, gen_random_uuid());
  old_poll mot_private.polls;
  labels text[];
  max_n integer;
  opens timestamptz;
  deadline timestamptz;
  description text;
begin
  perform mot_private.check_admin();
  perform mot_private.require(octet_length(p_data::text) <= 1048576 and mot_private.valid_lang(p_data->>'lang')
    and jsonb_typeof(p_data->'anonymous') = 'boolean' and jsonb_typeof(p_data->'strict') = 'boolean'
    and jsonb_typeof(p_data->'allow_change') = 'boolean'
    and jsonb_typeof(p_data->'max_choices') = 'number' and (p_data->>'max_choices') ~ '^[1-9][0-9]?$'
    and p_data->>'results' in ('live','closed','private')
    and p_data->>'visibility' in ('listed','link','admins'));
  labels := mot_private.options(p_data);
  max_n := (p_data->>'max_choices')::integer;
  description := mot_private.field(p_data,'body',5000,false);
  opens := mot_private.field(p_data, 'starts_at', 64)::timestamptz;
  deadline := mot_private.field(p_data, 'ends_at', 64)::timestamptz;
  perform mot_private.require(max_n <= cardinality(labels) and isfinite(opens) and isfinite(deadline)
    and opens < deadline and deadline > clock_timestamp());

  if p_id is not null then
    select * into old_poll from mot_private.polls where id = p_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    -- Even a stale editor cannot deanonymize an existing poll or reinterpret a ballot.
    if mot_private.poll_status(old_poll, clock_timestamp()) = 'closed'
      or exists(select 1 from mot_private.votes where poll_id = p_id)
      or (not (p_data->>'strict')::boolean and exists(select 1 from mot_private.vote_codes where poll_id = p_id))
    then raise exception 'POLL_LOCKED'; end if;
    delete from mot_private.poll_options where poll_id = p_id;
  end if;

  insert into mot_private.polls (
    id, title, body, lang, starts_at, ends_at, anonymous, strict, allow_change, max_choices, results, visibility
  ) values (
    poll_id_out, mot_private.field(p_data,'title',160), description, p_data->>'lang', opens, deadline,
    (p_data->>'anonymous')::boolean, (p_data->>'strict')::boolean, (p_data->>'allow_change')::boolean,
    max_n, p_data->>'results', p_data->>'visibility'
  ) on conflict (id) do update set
    title = excluded.title, body = excluded.body, lang = excluded.lang,
    starts_at = excluded.starts_at, ends_at = excluded.ends_at, anonymous = excluded.anonymous,
    strict = excluded.strict, allow_change = excluded.allow_change, max_choices = excluded.max_choices,
    results = excluded.results, visibility = excluded.visibility;
  insert into mot_private.poll_options(poll_id, position, label)
    select poll_id_out, pos, label from unnest(labels) with ordinality as x(label, pos);
  perform mot_private.set_translations(p_data, poll_id_out, null, cardinality(labels), description <> '');
  perform mot_private.log_action(case when p_id is null then 'create_poll' else 'edit_poll' end, poll_id_out);
  return poll_id_out;
exception
  when data_exception then raise exception 'INVALID_INPUT';
end
$$;

create function public.manage_poll(p_id uuid, p_action text, p_end timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p mot_private.polls;
  state text;
begin
  perform mot_private.check_admin();
  select * into p from mot_private.polls where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  state := mot_private.poll_status(p, clock_timestamp());
  case p_action
    when 'publish' then
      perform mot_private.require(state = 'draft' and p.ends_at > clock_timestamp());
      update mot_private.polls set published = true where id = p.id;
    when 'close' then
      if state not in ('active','upcoming') then raise exception 'POLL_CLOSED'; end if;
      update mot_private.polls set closed_at = clock_timestamp() where id = p.id;
    when 'extend' then
      if state not in ('active','upcoming') then raise exception 'POLL_CLOSED'; end if;
      perform mot_private.require(isfinite(p_end) and p_end > p.ends_at);
      update mot_private.polls set ends_at = p_end where id = p.id;
    when 'delete' then
      delete from mot_private.polls where id = p.id;
    else raise exception 'INVALID_INPUT';
  end case;
  perform mot_private.log_action(p_action || '_poll', p.id);
end
$$;

create function public.generate_codes(p_id uuid, p_count integer) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  p mot_private.polls;
  codes text[];
begin
  perform mot_private.check_admin();
  select * into p from mot_private.polls where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if mot_private.poll_status(p, clock_timestamp()) = 'closed' then raise exception 'POLL_CLOSED'; end if;
  perform mot_private.require(p.strict and p_count between 1 and 500);
  -- 122 random bits. Plaintext is returned exactly once and never logged here.
  select array_agg(upper(replace(gen_random_uuid()::text, '-', ''))) into codes from generate_series(1,p_count);
  insert into mot_private.vote_codes(poll_id, code_hash)
    select p.id, sha256(convert_to(value, 'UTF8')) from unnest(codes) value;
  perform mot_private.log_action('generate_codes', p.id);
  return codes;
end
$$;

create function public.cast_vote(p_id uuid, p_choices uuid[], p_code text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p mot_private.polls;
  previous mot_private.votes;
  identity_key bytea := mot_private.voter_key(p_id);
  code_key bytea;
  selected_vote uuid;
  display_name text;
begin
  if auth.uid() is null then raise exception 'FORBIDDEN'; end if;
  -- Serialize check and write against concurrent submissions, edits and closures.
  -- Check wall time *after* the lock, not the transaction's initial timestamp.
  select * into p from mot_private.polls where id = p_id and published for update;
  if not found or (p.visibility = 'admins' and mot_private.me() is null) then raise exception 'NOT_FOUND'; end if;
  if mot_private.poll_status(p, clock_timestamp()) <> 'active' then raise exception 'POLL_CLOSED'; end if;

  select * into previous from mot_private.votes v where v.poll_id = p.id and v.voter_key = identity_key;
  if previous.id is not null and not p.allow_change then raise exception 'DUPLICATE_VOTE'; end if;
  perform mot_private.require(array_ndims(p_choices) = 1 and cardinality(p_choices) between 1 and p.max_choices);
  -- Counting matching rows also rejects duplicate, NULL, and cross-poll option IDs.
  perform mot_private.require(cardinality(p_choices) = (select count(*) from mot_private.poll_options o
    where o.poll_id = p.id and o.id = any(p_choices)));
  if not p.anonymous then
    display_name := mot_private.field(jsonb_build_object('name', p_name), 'name', 64);
  end if;
  if p.strict then
    if coalesce(length(p_code),0) > 64 then raise exception 'INVALID_CODE'; end if;
    if previous.id is not null and coalesce(trim(p_code),'') = '' then
      -- An authenticated voter can amend their own ballot without redeeming a second code.
      code_key := previous.code_hash;
    else
      code_key := sha256(convert_to(upper(replace(trim(p_code), '-', '')), 'UTF8'));
      if (previous.id is not null and previous.code_hash is distinct from code_key)
        or not exists(select 1 from mot_private.vote_codes where poll_id = p.id and code_hash = code_key)
        or exists(select 1 from mot_private.votes where poll_id = p.id and code_hash = code_key
          and voter_key <> identity_key)
      then raise exception 'INVALID_CODE'; end if;
    end if;
  end if;
  perform mot_private.throttle('votes', 30, interval '1 minute');
  if mot_private.poll_status(p, clock_timestamp()) <> 'active' then raise exception 'POLL_CLOSED'; end if;
  if previous.id is null then
    insert into mot_private.votes(poll_id,voter_key,code_hash,nickname)
      values (p.id,identity_key,code_key,display_name) returning id into selected_vote;
  else
    selected_vote := previous.id;
    delete from mot_private.vote_choices where poll_id = p.id and vote_id = selected_vote;
    update mot_private.votes set nickname = display_name where id = selected_vote;
  end if;
  insert into mot_private.vote_choices(poll_id, vote_id, option_id)
    select p.id, selected_vote, value from unnest(p_choices) value;
end
$$;

create function public.send_mail(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform mot_private.require(octet_length(p_data::text) <= 65536
    and p_data->>'category' in ('leadership','rules','events','conflict','strategy','future','other')
    and p_data->>'urgency' in ('','low','normal','high'));
  perform mot_private.throttle('mail', 3, interval '10 minutes');
  insert into mot_private.mail(category, title, body, urgency, nickname)
  values (p_data->>'category', mot_private.field(p_data,'title',160,false),
    mot_private.field(p_data,'body',5000), p_data->>'urgency', mot_private.field(p_data,'nickname',64,false));
end
$$;

create function public.admin_mail() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform mot_private.check_admin();
  return (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]') from mot_private.mail m);
end
$$;

create function public.update_mail(p_id uuid, p_status text, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform mot_private.check_admin();
  perform mot_private.require(p_status in ('unread','review','progress','resolved','archived')
    and length(p_notes) <= 5000);
  update mot_private.mail set status = p_status, notes = p_notes where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform mot_private.log_action('update_mail', p_id);
end
$$;

-- An administrator may publish a separately written, redacted response as an
-- announcement. There is intentionally no public join to the private mailbox.
create function public.list_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'title', n.title, 'body', n.body, 'lang', n.lang,
    'created_at', n.created_at, 'translations', mot_private.get_translations(null, n.id)
  ) order by n.created_at desc), '[]') from mot_private.announcements n
$$;

create function public.save_notice(p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  notice_id_out uuid := coalesce(p_id, gen_random_uuid());
  heading text;
  content text;
begin
  perform mot_private.check_admin();
  perform mot_private.require(octet_length(p_data::text) <= 1048576 and mot_private.valid_lang(p_data->>'lang'));
  heading := mot_private.field(p_data, 'title', 160);
  content := mot_private.field(p_data, 'body', 5000);
  if p_id is null then
    insert into mot_private.announcements(id, title, body, lang)
      values (notice_id_out, heading, content, p_data->>'lang');
  else
    update mot_private.announcements set title = heading, body = content, lang = p_data->>'lang'
      where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  perform mot_private.set_translations(p_data, null, notice_id_out, null, true);
  perform mot_private.log_action(case when p_id is null then 'create_notice' else 'edit_notice' end, notice_id_out);
  return notice_id_out;
end
$$;

create function public.delete_notice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform mot_private.check_admin();
  delete from mot_private.announcements where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform mot_private.log_action('delete_notice', p_id);
end
$$;

create function public.admin_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select mot_private.check_admin()
$$;

create function public.admin_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform mot_private.check_admin(true);
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.user_id, 'role', a.role, 'email', u.email) order by a.role desc, u.email), '[]')
    from mot_private.admins a join auth.users u on a.user_id = u.id);
end
$$;

-- The dashboard can grant/revoke R4 only. No client has a path to create,
-- demote or delete the R5 account.
create function public.set_admin(p_email text, p_grant boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  account uuid;
begin
  perform mot_private.check_admin(true);
  perform mot_private.require(length(p_email) between 3 and 320 and p_grant is not null);
  select id into account from auth.users where lower(email) = lower(trim(p_email))
    and (not p_grant or (email_confirmed_at is not null and not is_anonymous and deleted_at is null
      and (banned_until is null or banned_until <= now())));
  if not found then raise exception 'NOT_FOUND'; end if;
  if exists(select 1 from mot_private.admins where user_id = account and role = 'R5') then
    raise exception 'FORBIDDEN';
  end if;
  if p_grant then
    insert into mot_private.admins(user_id, role) values (account, 'R4') on conflict do nothing;
  else
    delete from mot_private.admins where user_id = account and role = 'R4';
  end if;
  perform mot_private.log_action(case when p_grant then 'grant_admin' else 'revoke_admin' end, account);
end
$$;

create function public.admin_logs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform mot_private.check_admin();
  return (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc), '[]') from mot_private.audit a);
end
$$;

-- Explicitly revoke the Supabase default grants as well as PostgreSQL PUBLIC.
-- Never change privileges for unrelated functions in this project.
revoke all on all functions in schema mot_private from public, anon, authenticated;
revoke all on function
  public.list_polls(), public.get_poll(uuid), public.list_notices(),
  public.cast_vote(uuid,uuid[],text,text), public.send_mail(jsonb),
  public.admin_me(), public.admin_polls(), public.admin_poll(uuid), public.save_poll(uuid,jsonb),
  public.manage_poll(uuid,text,timestamptz), public.generate_codes(uuid,integer),
  public.admin_mail(), public.update_mail(uuid,text,text), public.save_notice(uuid,jsonb),
  public.delete_notice(uuid), public.admin_team(), public.set_admin(text,boolean), public.admin_logs()
from public, anon, authenticated;

grant execute on function public.list_polls(), public.get_poll(uuid), public.list_notices()
  to anon, authenticated;
grant execute on function
  public.cast_vote(uuid,uuid[],text,text), public.send_mail(jsonb),
  public.admin_me(), public.admin_polls(), public.admin_poll(uuid), public.save_poll(uuid,jsonb),
  public.manage_poll(uuid,text,timestamptz), public.generate_codes(uuid,integer),
  public.admin_mail(), public.update_mail(uuid,text,text), public.save_notice(uuid,jsonb),
  public.delete_notice(uuid), public.admin_team(), public.set_admin(text,boolean), public.admin_logs()
to authenticated;

notify pgrst, 'reload schema';
commit;
