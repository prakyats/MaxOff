-- App speed (owner 2, 3 and 23 Dec 2026): how fast each screen opens on the team's phones, for the Owner's
-- page (Reports → More reports). DATA-MODEL §9.z, ARCHITECTURE §18.4.
--
-- It measures the app, never a person: timings only, no name, no role, kept 30 days. A row counts the
-- openings of one screen that took so many milliseconds on one IST day, for one MaxOff version. Nothing
-- says who opened it, on which phone, at what time, after which screen or with which others, so there is
-- no id, no timestamp and no audit trigger (the log would name the member). Nobody has a privilege on the
-- table itself: app_speed_add writes it, app_speed reads it. Expand-only: one new table, two functions.

create table public.app_speed_times (
  org_id uuid not null references public.organizations (id),
  day date not null,
  version text not null check (version ~ '^[^[:cntrl:]]{1,40}$'),
  screen text not null check (char_length(screen) <= 80 and screen ~ '^(/([a-z][a-z-]*|:id))+$'),
  answer_ms integer not null check (answer_ms between 0 and 120000),
  openings integer not null check (openings > 0),
  primary key (org_id, day, version, screen, answer_ms)
);
comment on table public.app_speed_times is
  'App speed (owner 2, 3 and 23 Dec 2026): how many openings of a screen (its pattern, never an id) took '
  'answer_ms from the tap to the server''s first answer, by IST day and MaxOff version. Timings only: '
  'never who, which phone or when. Kept 30 days. No API privilege: app_speed_add writes, app_speed reads.';

alter table public.app_speed_times enable row level security;
revoke all on public.app_speed_times from public, anon, authenticated;

-- What one phone held, when MaxOff is put away ----------------------------------------------------------
create function public.app_speed_add(p_version text, p_times jsonb)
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

  -- In the key's order, so two phones put away at once never wait for each other in a circle.
  insert into public.app_speed_times as s (org_id, day, version, screen, answer_ms, openings)
  select v_org, v_today, p_version, x.screen, x.ms, count(*)
  from (
    select t.key as screen, round((m.ms)::numeric)::integer as ms
    from jsonb_each(p_times) t cross join lateral jsonb_array_elements(t.value) m(ms)
  ) x
  group by x.screen, x.ms
  order by x.screen, x.ms
  on conflict (org_id, day, version, screen, answer_ms)
    do update set openings = s.openings + excluded.openings;

  -- Kept 30 days (owner 2 Dec 2026): today and the 29 before.
  delete from public.app_speed_times s where s.org_id = v_org and s.day <= v_today - 30;
end;
$$;
comment on function public.app_speed_add(text, jsonb) is
  'App speed: counts the openings one phone held ({"/tasks": [210, 180]}: each screen with its times, 1 to '
  '40 in all) on today''s IST date and drops what is older than 30 days. An active permanent member only; '
  'nothing about the caller is kept.';
revoke all on function public.app_speed_add(text, jsonb) from public, anon, service_role;
grant execute on function public.app_speed_add(text, jsonb) to authenticated;

-- The page's one read ------------------------------------------------------------------------------------
create function public.app_speed()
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
#variable_conflict use_column
declare
  v_today date := app.today_ist();
  v_org uuid;
begin
  if not app.has_permission('reports.all') then
    perform app.fail('FORBIDDEN', 'Only the Owner can open this report.');
  end if;
  v_org := (select m.org_id from app.current_member() m);

  return query
  with kept as materialized (
    select t.day, t.version, t.screen, t.answer_ms, t.openings
    from public.app_speed_times t
    where t.org_id = v_org and t.day > v_today - 30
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
  names as (
    select j.name from judged j where j.nth = 1
  ),
  bars as (
    select n.name, array_agg(d.median order by back.n desc) as days
    from names n
    cross join generate_series(0, 13) as back(n)
    left join by_day d on d.name = n.name and d.day = v_today - back.n
    group by n.name
  )
  select nullif(n.name, ''), latest.median, latest.first_day, earlier.median, bars.days
  from names n
  join bars on bars.name = n.name
  join judged latest on latest.name = n.name and latest.nth = 1
  left join judged earlier on earlier.name = n.name and earlier.nth = 2
  order by n.name;
end;
$$;
comment on function public.app_speed() is
  'App speed (reports.all, the Owner): one row per screen, and one with screen null for all of them, once '
  'a release has 20 openings of it in the last 30 days: the median since the newest such release, that '
  'release''s first day, the median of the one before, and the last 14 days'' medians (null under 20 '
  'openings). Never how often a screen was opened, and nothing about who.';
revoke all on function public.app_speed() from public, anon, service_role;
grant execute on function public.app_speed() to authenticated;
