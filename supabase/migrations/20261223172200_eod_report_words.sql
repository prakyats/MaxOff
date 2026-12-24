-- The end-of-day alert says "1 task completed", not "1 tasks completed" (a live fault, found 23 Dec 2026 while
-- drawing the calm Alerts); "1 deliverable done" and "1 waits for you" with it.
--
-- app.eod_report_text() from 20261130140000_v31_one_truth, the same but for those three words. An alert
-- already written keeps its words, as always. Same signature and grants; no table or data touched. Append-only.

create or replace function app.eod_report_text(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_parts text[] := '{}';
  v_att text[] := '{}';
  v_tasks text[] := '{}';
  v_items text[] := '{}';
begin
  if p ? 'strip' then
    v_parts := array[
      (p #>> '{strip,deliverables_done}')
        || case when p #>> '{strip,deliverables_done}' = '1' then ' deliverable done' else ' deliverables done' end,
      (p #>> '{strip,overdue_now}') || ' overdue now',
      (p #>> '{strip,tasks_completed}')
        || case when p #>> '{strip,tasks_completed}' = '1' then ' task completed' else ' tasks completed' end,
      (p #>> '{strip,wait_for_you}')
        || case when p #>> '{strip,wait_for_you}' = '1' then ' waits for you' else ' wait for you' end];
    v_att := array['In ' || coalesce(p #>> '{attendance,counts,in}', '0')];
    if (p #>> '{attendance,counts,on_leave}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,on_leave}') || ' on leave');
    end if;
    if (p #>> '{attendance,counts,absent}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,absent}') || ' absent');
    end if;
    if (p #>> '{attendance,counts,waiting}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,waiting}') || ' waiting');
    end if;
    if (p #>> '{attendance,counts,end_not_recorded}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,end_not_recorded}') || ' not ended');
    end if;
    return array_to_string(v_parts, ' · ') || E'\n' || array_to_string(v_att, ' · ');
  end if;

  -- A report saved before v3.1: its words as they were, "deliverables" for "client items".
  if (p #>> '{attendance,counts,present}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,present}') || ' present');
  end if;
  if (p #>> '{attendance,counts,on_leave}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,on_leave}') || ' on leave');
  end if;
  if (p #>> '{attendance,counts,absent}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,absent}') || ' absent');
  end if;
  if (p #>> '{attendance,counts,end_not_recorded}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,end_not_recorded}') || ' end not recorded');
  end if;
  if (p #>> '{tasks,completed,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,completed,count}') || ' completed');
  end if;
  if (p #>> '{tasks,overdue,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,overdue,count}') || ' overdue');
  end if;
  if (p #>> '{tasks,handed_in,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,handed_in,count}') || ' waiting');
  end if;
  if cardinality(v_tasks) > 0 then
    v_parts := v_parts || ('Tasks: ' || array_to_string(v_tasks, ', '));
  end if;
  if (p #>> '{client_work,counts,done}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,done}') || ' done');
  end if;
  if (p #>> '{client_work,counts,sent_back}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,sent_back}') || ' sent back');
  end if;
  if (p #>> '{client_work,counts,reopened}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,reopened}') || ' reopened');
  end if;
  if cardinality(v_items) > 0 then
    v_parts := v_parts || ('Deliverables: ' || array_to_string(v_items, ', '));
  end if;
  if (p #>> '{tomorrow,events}') is not null and jsonb_array_length(p #> '{tomorrow,events}') > 0 then
    v_parts := v_parts || (jsonb_array_length(p #> '{tomorrow,events}')::text
      || case when jsonb_array_length(p #> '{tomorrow,events}') = 1 then ' event tomorrow' else ' events tomorrow' end);
  end if;
  if cardinality(v_parts) = 0 then
    return 'A quiet day.';
  end if;
  return array_to_string(v_parts, ' · ');
end;
$$;
