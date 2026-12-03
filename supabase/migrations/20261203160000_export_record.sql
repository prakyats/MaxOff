-- Master export (advisor-approved plan, 3 Dec 2026): "Everything, for your AI assistant". The text is
-- built in memory and sent only to the Owner's browser (ADR-0007 amendment 2026-12-03); nothing of it
-- is stored. These two functions keep only the fact of an export, for the audit and for "Since my last
-- export":
--   export_record(kind, mode, bytes, sections) writes one activity_log row (entity 'export', the
--     caller's member id, action 'exported', meta {kind, mode, bytes, sections}) and returns its time.
--     No content and no amounts, ever.
--   export_last(kind) returns the caller's last export of that kind (null when none).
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

create function public.export_last(p_kind text)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member uuid;
  v_org uuid;
begin
  if not app.has_permission('reports.all') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select m.id, m.org_id into v_member, v_org from app.current_member() m;
  return (
    select max(l.at) from public.activity_log l
    where l.org_id = v_org and l.entity = 'export' and l.entity_id = v_member
      and l.action = 'exported' and l.meta ->> 'kind' = p_kind
  );
end;
$$;

comment on function public.export_last(text) is
  'Master export: the caller''s last export of p_kind (null when none), for "Since my last export". '
  'reports.all only; security definer, filtered by the caller''s organization and member id.';

revoke all on function public.export_last(text) from public, anon, service_role;
grant execute on function public.export_last(text) to authenticated;
