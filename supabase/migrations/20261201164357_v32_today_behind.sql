-- v3.2 "Today" (owner-approved spec docs/handoff/one-truth-spec.md §A, Attention): the Owner's Today names each
-- client Admin behind on deliverables ("Ravi's clients · 2 overdue ›", opening the By Admin view). It reads v3.1's
-- one definition, app.deliverables_by_admin (the By Admin rule; an Owner-run client and one with no Admin are
-- "Yours", admin_id null), never a re-derivation. A thin public read for the screens.
-- security definer, for reports.all only (the Owner's, as the v3.0 reports): Today's Attention is the Owner's;
-- anyone else gets no row (never an error on a screen). The definer runs app.deliverables_by_admin over the
-- caller's organisation only. No money (invariant 2): counts and names only.
-- Expand-only: one new function. Append-only: never edit once applied.

create function public.deliverables_behind()
returns table (admin_id uuid, name text, overdue integer, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.admin_id, b.name, b.overdue, b.status
  from app.deliverables_by_admin((select m.org_id from app.current_member() m), app.today_ist()) b
  where b.overdue > 0 and app.has_permission('reports.all')
  order by b.overdue desc, b.name nulls last, b.admin_id;
$$;
comment on function public.deliverables_behind() is
  'v3.2 Today''s Attention: per client Admin with deliverables overdue now (app.deliverables_by_admin, the By '
  'Admin rule; admin_id null = the Owner''s own, "Yours"), the caller''s organisation, reports.all only (anyone '
  'else: no row). security definer. Counts and names only.';
revoke all on function public.deliverables_behind() from public, anon;
grant execute on function public.deliverables_behind() to authenticated, service_role;
