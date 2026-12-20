-- B1 compact (owner 20 Dec 2026: "shorter times everywhere"): the times Postgres writes into a
-- notification body or a message read as `core/time`'s formatTime / formatWallTime now do, the
-- minutes only when not :00: `6 pm`, `9:51 pm`, `5 am`. EXPAND-ONLY: `create or replace` of the two
-- helpers every such body goes through (app.notify_when, app.end_day_reminder,
-- public.attendance_end_day, public.task_remind and the rest call them); bodies already sent keep
-- their words (history is never rewritten). Signatures, grants and reach are unchanged.

-- `6 pm`, `9:51 pm`: an instant's IST time of day.
create or replace function app.ist_time(t timestamptz)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select replace(lower(to_char(t at time zone 'Asia/Kolkata', 'FMHH12:MI AM')), ':00 ', ' ');
$$;

comment on function app.ist_time(timestamptz) is
  'B1 compact (owner 20 Dec 2026): an instant''s IST time of day as MaxOff shows every time, `6 pm`, `9:51 pm` (core/time formatTime).';

-- `5 am`, `9:30 am`: a stored wall-clock time (a settings cutoff or reminder time).
create or replace function app.wall_time(t time)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select replace(lower(to_char(t, 'FMHH12:MI AM')), ':00 ', ' ');
$$;

comment on function app.wall_time(time) is
  'B1 compact (owner 20 Dec 2026): a wall-clock time as MaxOff shows every time, `5 am`, `9:30 am` (core/time formatWallTime).';
