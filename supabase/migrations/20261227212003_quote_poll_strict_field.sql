-- Hosted PostgreSQL 17 PL/pgSQL treats unquoted STRICT specially in
-- record access (42703). Keep identifiers, function bodies, grants and
-- security settings intact except for quoting the affected record field.
do $migration$
declare
  target regprocedure;
  definition text;
begin
  foreach target in array array[
    'mot_private.read_poll(mot_private.polls,boolean,boolean)'::regprocedure,
    'public.generate_codes(uuid,integer)'::regprocedure,
    'public.cast_vote(uuid,uuid[],text,text)'::regprocedure
  ] loop
    definition := pg_catalog.pg_get_functiondef(target);
    if position('p.strict' in definition) > 0 then
      execute replace(definition, 'p.strict', 'p."strict"');
    end if;
  end loop;
end
$migration$;
