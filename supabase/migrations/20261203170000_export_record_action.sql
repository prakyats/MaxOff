-- Master export review (advisor, 3 Dec 2026): the audit records what the Owner DID with the text,
-- not the build. One row per Copy for AI, Share to… or Download .md, with meta.action; a Build alone
-- (or a "Build again") records nothing, so "Since my last export" and "Last: …" (export_state) move
-- only when the text left MaxOff.
--   export_record(kind, mode, action, bytes, sections): the same guard, checks and row as
--   20261203160000's export_record, plus meta.action (copy | share | download). That four-argument
--   version stays (expand-only), no longer called by the app.
-- reports.all only, checked first; security definer, filtered by the caller's organization and member
-- id; search_path empty; authenticated only. Never the content, never an amount.

create function public.export_record(
  p_kind text,
  p_mode text,
  p_action text,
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
  if p_action is null or p_action not in ('copy', 'share', 'download') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'action';
  end if;
  if p_bytes is null or p_bytes < 0 or p_sections is null or cardinality(p_sections) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'size';
  end if;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta, at)
  values (v_org, v_member, 'export', v_member, 'exported',
    jsonb_build_object('kind', p_kind, 'mode', p_mode, 'action', p_action, 'bytes', p_bytes,
      'sections', to_jsonb(p_sections)),
    v_at);
  return v_at;
end;
$$;

comment on function public.export_record(text, text, text, integer, text[]) is
  'Master export: records that the Owner copied, shared or downloaded the text (kind, mode, action, '
  'size, section names; never content or amounts) in activity_log and returns the time. '
  'reports.all only; security definer, filtered by the caller''s organization and member id.';

revoke all on function public.export_record(text, text, text, integer, text[]) from public, anon, service_role;
grant execute on function public.export_record(text, text, text, integer, text[]) to authenticated;
