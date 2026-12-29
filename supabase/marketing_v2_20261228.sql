-- Execute BEFORE deploying the new Worker. No historical rows are removed or rewritten.
-- Check actual constraint names first if the schema was customized.
begin;
alter table public.marketing_events
  add column if not exists event_id uuid,
  add column if not exists site_hostname text,
  add column if not exists referrer_domain text,
  add column if not exists utm_id text,
  add column if not exists gclid text,
  add column if not exists fbclid text,
  add column if not exists gbraid text,
  add column if not exists wbraid text,
  add column if not exists consent_analytics boolean,
  add column if not exists consent_ads boolean,
  add column if not exists consent_version integer;

-- The initial SQL defined this exact check; abort rather than silently drop an unexpected customized constraint.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid='public.marketing_events'::regclass and contype='c'
      and pg_get_constraintdef(oid) ilike '%event_name%'
      and conname <> 'marketing_events_event_name_check'
  loop
    raise exception 'Unexpected event_name constraint: %. Review manually before proceeding.', c;
  end loop;
end $$;
alter table public.marketing_events drop constraint if exists marketing_events_event_name_check;
alter table public.marketing_events add constraint marketing_events_event_name_check
  check (event_name in ('site_visit','whatsapp_click','puppy_view'));

-- Non-partial unique index allows PostgREST ON CONFLICT(event_id); multiple nulls
-- remain valid for legacy rows and the former tracker during the staged deployment.
create unique index if not exists marketing_events_event_id_uidx
  on public.marketing_events(event_id);
create index if not exists marketing_events_site_day_idx
  on public.marketing_events(site_hostname,occurred_at desc);
comment on column public.marketing_events.event_id is
  'Unique action identifier across browser, database and future server conversion. NULL for events before v2.';
comment on column public.marketing_events.consent_version is
  'Version of consent recorded by instrumented client. NULL = historical consent not recorded. Not proof by itself.';
-- No permissions granted to anon or authenticated. Existing reporting RPCs remain unchanged.
commit;
