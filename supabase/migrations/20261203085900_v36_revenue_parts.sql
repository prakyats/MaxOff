-- v3.6 (owner decision 3 Dec 2026; advisor 3 Dec): ONE definition of how a revenue line, or a set
-- of lines, splits into Achieved, On hold, Closed not achieved and what is still open ("Remaining" on
-- every screen). The app's mirror is `revenueParts` / `remainingOpen` in modules/revenue/domain/
-- revenue.ts, tested on the same fixture rows (pgTAP 171 and the unit test); v3.5's month snapshot
-- calls these too, so a saved month and the live screens split the same way.
--
--   app.revenue_open(p, a, h, c)  = greatest(p − a − h − c, 0)
--   app.revenue_parts(p, a, held, c) → on_hold = held ? greatest(p − a − c, 0) : 0,
--                                      closed_not_achieved = c,
--                                      open = app.revenue_open(p, a, on_hold, c)
--
-- A set of lines (a client, a category, a month): sum a, h and c over the lines (h from each line's
-- revenue_parts), then open = app.revenue_open(Σp, Σa, Σh, Σc). Never sum per-line opens. When
-- Achieved overflows Potential (an Owner adjustment, deliverables added on top) open is 0; nothing
-- is capped, and a + h + c + open = p whenever a + h + c ≤ p.
--
-- app.revenue_cycles' per-line `remaining` (Potential − Achieved, on hold and closed inside) is left
-- as it is for what reads it; no screen shows it as "Remaining" any more.
--
-- EXPAND-ONLY: two new immutable helpers. Append-only: never edit once applied.

create function app.revenue_open(
  p_potential numeric, p_achieved numeric, p_on_hold numeric, p_closed_not_achieved numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select greatest(coalesce(p_potential, 0) - coalesce(p_achieved, 0) - coalesce(p_on_hold, 0)
                  - coalesce(p_closed_not_achieved, 0), 0);
$$;
comment on function app.revenue_open(numeric, numeric, numeric, numeric) is
  'v3.6 (owner 3 Dec 2026): what is still open, the screens'' "Remaining": greatest(potential − '
  'achieved − on hold − closed not achieved, 0). For a set of lines, pass the summed parts.';
revoke all on function app.revenue_open(numeric, numeric, numeric, numeric) from public;
grant execute on function app.revenue_open(numeric, numeric, numeric, numeric) to authenticated, service_role;

create function app.revenue_parts(
  p_potential numeric, p_achieved numeric, p_held boolean, p_closed_not_achieved numeric,
  out on_hold numeric, out closed_not_achieved numeric, out open numeric)
language sql
immutable
set search_path = ''
as $$
  with h as (
    select case when coalesce(p_held, false)
                then greatest(coalesce(p_potential, 0) - coalesce(p_achieved, 0)
                              - coalesce(p_closed_not_achieved, 0), 0)
                else 0 end as on_hold
  )
  select h.on_hold, coalesce(p_closed_not_achieved, 0),
         app.revenue_open(p_potential, p_achieved, h.on_hold, p_closed_not_achieved)
  from h;
$$;
comment on function app.revenue_parts(numeric, numeric, boolean, numeric) is
  'v3.6 (owner 3 Dec 2026): one line''s split: on_hold (a held line''s potential − achieved − closed, '
  'never below 0; 0 when not held), closed_not_achieved, and open (app.revenue_open).';
revoke all on function app.revenue_parts(numeric, numeric, boolean, numeric) from public;
grant execute on function app.revenue_parts(numeric, numeric, boolean, numeric) to authenticated, service_role;
