-- Master export (advisor-approved plan, 3 Dec 2026): "Everything, for your AI assistant". The text is
-- built in memory and sent only to the Owner's browser (ADR-0007 amendment 2026-12-03); nothing of it
-- is stored. These two functions keep only the fact of an export, for the audit and for "Since my last
-- export":
--   export_record(kind, mode, bytes, sections) writes one activity_log row (entity 'export', the
--     caller's member id, action 'exported', meta {kind, mode, bytes, sections}) and returns its time.
--     No content and no amounts, ever.
--   export_state(kind) returns the caller's last export of that kind (null when none) and whether
--     Full is suggested today: Mondays and the month's first and last working day (advisor 3 Dec).
-- reports.all only (the Owner), checked first. SECURITY DEFINER: the insert and the read are filtered
-- by the caller's own organization and member id explicitly; search_path empty; authenticated only.

create function public.export_record(
  p_kind text,
  p_mode text,
  p_bytes integer,
  p_sections text[]
)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member uuid;
  v_org uuid;
  v_at timestamptz := now();
begin
  if not app.has_permission('reports.all') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select m.id, m.org_id into v_member, v_org from app.current_member() m;
  if v_member is null then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('everything') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'kind';
  end if;
  if p_mode is null or p_mode not in ('full', 'since_last') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'mode';
  end if;
  if p_bytes is null or p_bytes < 0 or p_sections is null or cardinality(p_sections) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'size';
  end if;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta, at)
  values (v_org, v_member, 'export', v_member, 'exported',
    jsonb_build_object('kind', p_kind, 'mode', p_mode, 'bytes', p_bytes,
      'sections', to_jsonb(p_sections)),
    v_at);
  return v_at;
end;
$$;

comment on function public.export_record(text, text, integer, text[]) is
  'Master export: records that the Owner exported (kind, mode, size, section names; never content '
  'or amounts) in activity_log and returns the time. reports.all only; security definer, filtered '
  'by the caller''s organization and member id.';

revoke all on function public.export_record(text, text, integer, text[]) from public, anon, service_role;
grant execute on function public.export_record(text, text, integer, text[]) to authenticated;

create function public.export_state(p_kind text)
returns table (last_at timestamptz, suggest_full boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member uuid;
  v_org uuid;
  v_today date := app.today_ist();
  v_first date := date_trunc('month', app.today_ist())::date;
  v_last date := (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date;
begin
  if not app.has_permission('reports.all') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select m.id, m.org_id into v_member, v_org from app.current_member() m;
  return query
  with working as (
    select g.d::date as d
    from generate_series(v_first, v_last, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  )
  select
    (select max(l.at) from public.activity_log l
      where l.org_id = v_org and l.entity = 'export' and l.entity_id = v_member
        and l.action = 'exported' and l.meta ->> 'kind' = p_kind),
    -- Full is suggested on Mondays and on the month's first and last working day (advisor 3 Dec);
    -- the Owner can switch either way.
    extract(isodow from v_today) = 1
      or v_today = (select min(w.d) from working w)
      or v_today = (select max(w.d) from working w);
end;
$$;

comment on function public.export_state(text) is
  'Master export: the caller''s last export of p_kind (null when none), the start of "Since my last '
  'export", and whether Full is suggested today (Mondays, the month''s first and last working day). '
  'reports.all only; security definer, filtered by the caller''s organization and member id.';

revoke all on function public.export_state(text) from public, anon, service_role;
grant execute on function public.export_state(text) to authenticated;

-- "What changed since …" reads activity_log by time across the organization (never its diff or
-- meta): an index on the time, so the read never scans the whole log.
create index activity_log_org_at_idx on public.activity_log (org_id, at desc);
