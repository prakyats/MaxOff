-- App speed counts laptops too (owner 24 Dec 2026, "Yes, all of it", on the picture of the real page): most of
-- the team works on a laptop, and only phones were counted. DATA-MODEL §9.z, ARCHITECTURE §18.4.
--
-- A laptop sends what a phone sends, and the one word that it is a laptop: timings only, no name, no role, no
-- device, kept 30 days, never under 20 openings and never a count. The two are never mixed: a laptop on the
-- office's Wi-Fi answers on other terms, and a day with more of them would read as faster. So laptops have a
-- table of their own, of the same shape and as closed; the phones' rows stay as they are.
--
-- What is added: public.app_speed_laptop_times, public.app_speed_add_laptop, public.app_speed_devices (the
-- page's one read from now on) and two helpers in app that hold the rules once. app_speed_add and
-- app_speed_recent keep their signature, answers and grants and go by the same helpers: the version before this one
-- still calls them while this release goes out and after a rollback. app_speed, which only v4.27.0 and older read,
-- is not touched. Expand-only.

create table public.app_speed_laptop_times (
  org_id uuid not null references public.organizations (id),
  day date not null,
  version text not null check (version ~ '^[^[:cntrl:]]{1,40}$'),
  screen text not null check (char_length(screen) <= 80 and screen ~ '^(/([a-z][a-z-]*|:id))+$'),
  answer_ms integer not null check (answer_ms between 0 and 120000),
  openings integer not null check (openings > 0),
  primary key (org_id, day, version, screen, answer_ms)
);
comment on table public.app_speed_laptop_times is
  'App speed on laptops (owner 24 Dec 2026): as app_speed_times, counted apart from the phones. How many openings of '
  'a screen (its pattern, never an id) took answer_ms from the click to the server''s first answer, by IST day and '
  'MaxOff version. Timings only: never who, which laptop or when. Kept 30 days. No API privilege: '
  'app_speed_add_laptop writes, app_speed_devices reads.';

alter table public.app_speed_laptop_times enable row level security;
revoke all on public.app_speed_laptop_times from public, anon, authenticated;

-- What one device held, read and refused in one place -----------------------------------------------------
create function app.app_speed_counted(p_version text, p_times jsonb)
returns table (screen text, ms integer, openings integer)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_version is null or p_version !~ '^[^[:cntrl:]]{1,40}$'
     or jsonb_typeof(p_times) is distinct from 'object' then
    perform app.fail('VALIDATION', 'Not a list of times.');
  end if;
  if exists (
    select 1 from jsonb_each(p_times) t
    where char_length(t.key) > 80 or t.key !~ '^(/([a-z][a-z-]*|:id))+$'
      or jsonb_typeof(t.value) is distinct from 'array'
  ) then
    perform app.fail('VALIDATION', 'Not a list of times.');
  end if;
  -- The cast only where there is a number to cast.
  if (
    select count(*) between 1 and 40
      and bool_and(case when jsonb_typeof(m.ms) = 'number' then (m.ms)::numeric between 0 and 120000 else false end)
    from jsonb_each(p_times) t cross join lateral jsonb_array_elements(t.value) m(ms)
  ) is not true then
    perform app.fail('VALIDATION', 'Not a list of times.');
  end if;

  -- In the key's order, so two devices put away at once never wait for each other in a circle.
  return query
  select x.screen, x.ms, count(*)::integer
  from (
    select t.key as screen, round((m.ms)::numeric)::integer as ms
    from jsonb_each(p_times) t cross join lateral jsonb_array_elements(t.value) m(ms)
  ) x
  group by x.screen, x.ms
  order by x.screen, x.ms;
end;
$$;
comment on function app.app_speed_counted(text, jsonb) is
  'App speed: one device''s times ({"/tasks": [210, 180]}, 1 to 40 in all) as rows to count, refused whole when '
  'anything in them is no time (VALIDATION).';
revoke all on function app.app_speed_counted(text, jsonb) from public, anon, authenticated;
grant execute on function app.app_speed_counted(text, jsonb) to service_role;

create or replace function public.app_speed_add(p_version text, p_times jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Only to know it is one of the team; nothing about them is kept.
  v_org uuid := (select m.org_id from app.current_member() m);
  v_today date := app.today_ist();
begin
  if v_org is null then
    perform app.fail('UNAUTHENTICATED', 'Sign in again.');
  end if;
  insert into public.app_speed_times as s (org_id, day, version, screen, answer_ms, openings)
  select v_org, v_today, p_version, c.screen, c.ms, c.openings from app.app_speed_counted(p_version, p_times) c
  on conflict (org_id, day, version, screen, answer_ms)
    do update set openings = s.openings + excluded.openings;

  -- Kept 30 days (owner 2 Dec 2026): today and the 29 before, whichever kind of device sends.
  delete from public.app_speed_times s where s.org_id = v_org and s.day <= v_today - 30;
  delete from public.app_speed_laptop_times s where s.org_id = v_org and s.day <= v_today - 30;
end;
$$;

create function public.app_speed_add_laptop(p_version text, p_times jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (select m.org_id from app.current_member() m);
  v_today date := app.today_ist();
begin
  if v_org is null then
    perform app.fail('UNAUTHENTICATED', 'Sign in again.');
  end if;
  insert into public.app_speed_laptop_times as s (org_id, day, version, screen, answer_ms, openings)
  select v_org, v_today, p_version, c.screen, c.ms, c.openings from app.app_speed_counted(p_version, p_times) c
  on conflict (org_id, day, version, screen, answer_ms)
    do update set openings = s.openings + excluded.openings;

  delete from public.app_speed_times s where s.org_id = v_org and s.day <= v_today - 30;
  delete from public.app_speed_laptop_times s where s.org_id = v_org and s.day <= v_today - 30;
end;
$$;
comment on function public.app_speed_add_laptop(text, jsonb) is
  'App speed: as app_speed_add, for a laptop. An active permanent member only; nothing about the caller is kept.';
revoke all on function public.app_speed_add_laptop(text, jsonb) from public, anon, service_role;
grant execute on function public.app_speed_add_laptop(text, jsonb) to authenticated;

-- The figures of one kind of device ------------------------------------------------------------------------
create function app.app_speed_of(p_org uuid, p_laptops boolean)
returns table (
  screen text,
  now_ms integer,
  since date,
  before_ms integer,
  days integer[]
)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := app.today_ist();
begin
  return query
  with kept as materialized (
    select t.day, t.version, t.screen, t.answer_ms, t.openings
    from public.app_speed_times t
    where not p_laptops and t.org_id = p_org and t.day > v_today - 30
    union all
    select t.day, t.version, t.screen, t.answer_ms, t.openings
    from public.app_speed_laptop_times t
    where p_laptops and t.org_id = p_org and t.day > v_today - 30
  ),
  -- A release is a version, and the newest has the highest number, whichever phone still runs an older
  -- one. A test copy's label is no number: by the day it was first seen.
  releases as (
    select r.version, r.first_day,
      row_number() over (
        order by
          case when r.version ~ '^v\d{1,4}\.\d{1,4}\.\d{1,4}$'
            then string_to_array(substr(r.version, 2), '.')::integer[] end desc nulls last,
          r.first_day desc, r.version desc
      ) as place
    from (select k.version, min(k.day) as first_day from kept k group by k.version) r
  ),
  -- Every time for its own screen, and once more for every screen together ('').
  timed as (
    select k.screen as name, k.version, k.day, k.answer_ms, k.openings from kept k
    union all
    select '', k.version, k.day, k.answer_ms, k.openings from kept k
  ),
  -- The median of counted times: the first at which half of the openings are in.
  by_release as (
    select x.name, x.version,
      min(x.answer_ms) filter (where 2 * x.so_far >= x.openings) as median,
      max(x.openings) as openings
    from (
      select t.name, t.version, t.answer_ms,
        sum(sum(t.openings)) over (partition by t.name, t.version order by t.answer_ms) as so_far,
        sum(sum(t.openings)) over (partition by t.name, t.version) as openings
      from timed t
      group by t.name, t.version, t.answer_ms
    ) x
    group by x.name, x.version
  ),
  -- Twenty openings, here and for a day below: under that a median is noise (the runbook's rule), and one
  -- or two phones could be behind it, so a release or a day with fewer says nothing.
  judged as (
    select b.name, b.median, r.first_day,
      row_number() over (partition by b.name order by r.place) as nth
    from by_release b
    join releases r on r.version = b.version
    where b.openings >= 20
  ),
  by_day as materialized (
    select x.name, x.day,
      min(x.answer_ms) filter (where 2 * x.so_far >= x.openings) as median
    from (
      select t.name, t.day, t.answer_ms,
        sum(sum(t.openings)) over (partition by t.name, t.day order by t.answer_ms) as so_far,
        sum(sum(t.openings)) over (partition by t.name, t.day) as openings
      from timed t
      where t.day > v_today - 14
      group by t.name, t.day, t.answer_ms
    ) x
    group by x.name, x.day
    having max(x.openings) >= 20
  ),
  -- Only what may be said: a screen opened less is not even named, for its name would tell that somebody
  -- opened it.
  -- What no release has twenty openings of (a day with many releases): the last 7 days, today and the
  -- six before, every version together, by the same twenty.
  together as (
    select x.name, min(x.answer_ms) filter (where 2 * x.so_far >= x.openings) as median
    from (
      select t.name, t.answer_ms,
        sum(sum(t.openings)) over (partition by t.name order by t.answer_ms) as so_far,
        sum(sum(t.openings)) over (partition by t.name) as openings
      from timed t
      where t.day > v_today - 7
        and not exists (select 1 from judged j where j.name = t.name)
      group by t.name, t.answer_ms
    ) x
    group by x.name
    having max(x.openings) >= 20
  ),
  names as (
    select j.name from judged j where j.nth = 1
    union all
    select g.name from together g
  ),
  bars as (
    select n.name, array_agg(d.median order by back.n desc) as days
    from names n
    cross join generate_series(0, 13) as back(n)
    left join by_day d on d.name = n.name and d.day = v_today - back.n
    group by n.name
  )
  select nullif(n.name, ''), coalesce(latest.median, g.median), latest.first_day, earlier.median, bars.days
  from names n
  join bars on bars.name = n.name
  left join judged latest on latest.name = n.name and latest.nth = 1
  left join together g on g.name = n.name
  left join judged earlier on earlier.name = n.name and earlier.nth = 2
  order by n.name;
end;
$$;
comment on function app.app_speed_of(uuid, boolean) is
  'App speed: the figures of the phones, or of the laptops, as app_speed_recent answers them (its rules stand there). '
  'For app_speed_recent and app_speed_devices, which ask who is calling.';
revoke all on function app.app_speed_of(uuid, boolean) from public, anon, authenticated;
grant execute on function app.app_speed_of(uuid, boolean) to service_role;

create or replace function public.app_speed_recent()
returns table (
  screen text,
  now_ms integer,
  since date,
  before_ms integer,
  days integer[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.has_permission('reports.all') then
    perform app.fail('FORBIDDEN', 'Only the Owner can open this report.');
  end if;
  return query select * from app.app_speed_of((select m.org_id from app.current_member() m), false);
end;
$$;

-- The page's one read: both, never mixed.
create function public.app_speed_devices()
returns table (
  laptop boolean,
  screen text,
  now_ms integer,
  since date,
  before_ms integer,
  days integer[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if not app.has_permission('reports.all') then
    perform app.fail('FORBIDDEN', 'Only the Owner can open this report.');
  end if;
  v_org := (select m.org_id from app.current_member() m);
  return query
  select false, p.* from app.app_speed_of(v_org, false) p
  union all
  select true, l.* from app.app_speed_of(v_org, true) l;
end;
$$;
comment on function public.app_speed_devices() is
  'App speed (reports.all, the Owner): app_speed_recent''s rows for the phones (laptop false) and, by the same rules and never '
  'mixed with them, for the laptops (laptop true). Never how often a screen was opened, and nothing about who.';
revoke all on function public.app_speed_devices() from public, anon, service_role;
grant execute on function public.app_speed_devices() to authenticated;
