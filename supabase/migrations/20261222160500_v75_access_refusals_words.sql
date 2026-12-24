-- v7.5: the words of the Owner's morning note (owner 22 Dec 2026, sample 5; WORKFLOWS §9). When, for whom
-- and from how many (more than 20 in a day) are as in v75_access_refusals; only the title and the line under
-- it change. The same signature, so its grants stay as they are. Expand-only. pgTAP 206.
create or replace function public.access_refusals_daily(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- More than this many refusals in one IST day puts a member in the note (the owner's 20).
  c_more_than constant integer := 20;
  v_day date := app.to_ist_date(p_now) - 1;
  v_org record;
  v_owner uuid;
  v_rows jsonb;
  v_count integer;
  v_names text;
  v_first record;
  v_title text;
  v_body text;
  v_link text;
  v_notes integer := 0;
begin
  for v_org in select o.id from public.organizations o order by o.id loop
    -- One run at a time per organisation: two overlapping runs cannot both send the note.
    perform pg_advisory_xact_lock(hashtext('access_refusals_daily:' || v_org.id::text));
    v_owner := app.org_owner_id(v_org.id);
    if v_owner is null then
      continue;
    end if;

    select count(*)::integer,
           jsonb_agg(jsonb_build_object('member_id', r.member_id, 'refusals', r.refusals)
                     order by r.refusals desc, m.full_name, r.member_id),
           string_agg(m.full_name || ' ' || r.refusals, ' · '
                      order by r.refusals desc, m.full_name, r.member_id)
      into v_count, v_rows, v_names
    from public.access_refusals r
    join public.members m on m.id = r.member_id
    where r.org_id = v_org.id and r.day = v_day and r.noted_at is null
      and r.refusals > c_more_than;

    if v_count = 0 then
      continue;
    end if;

    if v_count = 1 then
      select r.member_id, r.refusals, m.full_name into v_first
      from public.access_refusals r
      join public.members m on m.id = r.member_id
      where r.org_id = v_org.id and r.day = v_day and r.noted_at is null
        and r.refusals > c_more_than;
      v_title := v_first.full_name || ' was refused ' || v_first.refusals || ' times yesterday';
      v_body := 'Often an old link. Worth asking.';
      v_link := '/people/' || v_first.member_id;
    else
      v_title := v_count || ' people were refused more than ' || c_more_than || ' times yesterday';
      v_body := v_names || '. Often an old link. Worth asking.';
      v_link := '/people';
    end if;

    perform app.notify(array[v_owner], 'access_refusals', left(v_title, 200), left(v_body, 2000),
      v_link, null, null, jsonb_build_object('day', v_day, 'members', v_rows), null);

    update public.access_refusals set noted_at = p_now
    where org_id = v_org.id and day = v_day and noted_at is null and refusals > c_more_than;
    v_notes := v_notes + 1;
  end loop;
  return v_notes;
end;
$$;
