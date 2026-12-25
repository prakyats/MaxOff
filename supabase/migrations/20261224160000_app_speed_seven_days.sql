-- App speed on a day with many releases (owner 24 Dec 2026, "App speed: yes", on the picture of the real
-- page): the last 7 days together, until a release has openings enough of its own. DATA-MODEL §9.z.
--
-- Each release counts anew, and a screen is said once one release has 20 openings of it. Seven releases
-- went out on the morning of 24 December, so none had 20 of anything and the page said "No timings yet".
-- Now a screen that no release has 20 openings of is said from the last 7 days, whatever the version, once
-- those are 20: then `since` and `before_ms` are null, for a mix of versions is no release and is never
-- called faster or slower. As soon as one release has its own 20, that is what is said, as before. By
-- screen, and by the same rule for every screen together.
--
-- Still never under 20 openings, never a count, and a screen with fewer is not named.
--
-- A function of its own, public.app_speed_recent, the page's one read from now on: app_speed's body
-- (20261223153013) with one more set and its use. app_speed stays word for word as it is, because the version
-- before this one reads it, while this release goes out and after a rollback, and its page has no words for a
-- `since` that is null: its panel fails. No table, column or policy. Expand-only.

create function public.app_speed_recent()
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
comment on function public.app_speed_recent() is
  'App speed (reports.all, the Owner): app_speed''s rows, and where no release has 20 openings of a screen, or of all of '
  'them, the median of the last 7 days, every version together, from 20 openings on, with no first day and nothing '
  'before. Never how often a screen was opened, and nothing about who.';
revoke all on function public.app_speed_recent() from public, anon, service_role;
grant execute on function public.app_speed_recent() to authenticated;
