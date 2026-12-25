-- The alert of an expense claim says what the claim was for (owner, 24 Dec 2026: "Yes, say what for";
-- WORKFLOWS §9): "Travel · Auto to the shoot · 24 Dec" where it said "Travel · 24 Dec", or the date alone.
-- **Never the amount** (invariant 2), not one the claimer typed into those words either.
--
-- 1. app.expense_claim_words(): the kind, what for, the date.
-- 2. The three functions that send these alerts use it. Each is its newest body with that one expression
--    changed; who is told, the title, the link and the payload stay. Alerts already sent keep their words.
--
-- Expand-only: no table or column changes; the same signatures and grants. pgTAP 256.

create function app.expense_claim_words(p_claim_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_words text;
  v_date date;
  v_amount numeric;
  v_own text;
  v_number constant text := '\d[\d,]*(?:\.\d+)?(?:k\M)?';
begin
  select li.name, c.note, c.expense_date, c.amount into v_kind, v_words, v_date, v_amount
  from public.expense_claims c
  join public.list_items li on li.id = c.category_id
  where c.id = p_claim_id;
  if v_date is null then
    return null;
  end if;

  -- A number written as money: "₹450", "Rs. 450/-", "450 INR".
  v_words := regexp_replace(v_words,
    '(?:₹|\m(?:rs|inr)(?![a-z])\.?)\s*' || v_number || '(?:\s*/-)?', '', 'gi');
  v_words := regexp_replace(v_words,
    '\m' || v_number || '\s*(?:/-|₹|(?:rs|inr)\M\.?)', '', 'gi');
  -- The claim's own amount written as a bare number: "450", "1,200", "80.5", "80.50".
  v_own := regexp_replace(trunc(v_amount)::text, '(\d)(?=\d)', '\1,?', 'g')
    || case when v_amount = trunc(v_amount) then '(?:\.0{1,2})?'
            else '\.' || rtrim(split_part(v_amount::text, '.', 2), '0') || '0?' end;
  v_words := regexp_replace(v_words, '(?<!\w)(?<!\d[.,])' || v_own || '(?!\w|[.,]\d)', '', 'g');
  -- What that leaves behind, and line breaks: an alert is one line.
  v_words := regexp_replace(replace(v_words, '₹', ''), '\(\s*\)', '', 'g');
  v_words := btrim(regexp_replace(v_words, '\s+', ' ', 'g'), ' ,;:=·–-');
  v_words := regexp_replace(v_words, '[ ,;:=·–-]+\.$', '');

  return concat_ws(' · ', v_kind, nullif(v_words, ''), app.notify_date(v_date));
end;
$$;
comment on function app.expense_claim_words(uuid) is
  'What an alert says of an expense claim (WORKFLOWS §9; owner 24 Dec 2026): its kind, what it was for, its date.'
  ' Never the amount: one the claimer typed into the words (₹450, Rs 450, 450/-, the claim''s own number) is left'
  ' out. The words as typed stand on the claim. service_role only; called by the expense_claim_* functions.';
revoke all on function app.expense_claim_words(uuid) from public, anon, authenticated;
grant execute on function app.expense_claim_words(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.expense_claim_decide(claim_id uuid, decision text, reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_reason text := app.clean_reason(reason);
  v_claim public.expense_claims;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.expenses_require_decider() r;
  if decision is null or decision not in ('approve', 'reject') then
    perform app.fail('VALIDATION', 'The decision is approve or reject.');
  end if;
  if decision = 'reject' and v_reason is null then
    perform app.fail('REASON_REQUIRED', 'A rejection needs a reason.');
  end if;
  v_claim := app.expense_claim_lock(claim_id, v_org);
  if v_claim.state <> 'submitted' then
    perform app.fail('INVALID_STATE', case v_claim.state
      when 'withdrawn' then 'This claim was withdrawn.'
      else 'This claim has already been decided.' end);
  end if;

  if decision = 'approve' then
    perform set_config('app.audit_override', jsonb_build_object('action', 'approved')::text, true);
    update public.expense_claims
    set state = 'approved', decided_by = v_caller, decided_at = now()
    where id = v_claim.id;
  else
    perform set_config('app.audit_override', jsonb_build_object('action', 'rejected')::text, true);
    update public.expense_claims
    set state = 'rejected', decided_by = v_caller, decided_at = now(), decision_reason = v_reason
    where id = v_claim.id;
  end if;
  -- WORKFLOWS §9 "Expense claim approved / rejected": the member, no amount in the text (5.1).
  perform app.notify(array[v_claim.member_id], 'expense_decided',
    case when decision = 'approve' then 'Expense claim approved' else 'Expense claim rejected' end,
    format('%s%s', app.expense_claim_words(v_claim.id),
      case when v_reason is null then '' else ' · ' || v_reason end),
    '/leave/expenses', 'expense_claims', v_claim.id,
    jsonb_build_object('claim_id', v_claim.id, 'decision', decision));
  return v_claim.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.expense_claim_mark_paid(claim_id uuid, paid_on date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_today date := app.today_ist();
  v_paid_on date := coalesce(paid_on, app.today_ist());
  v_claim public.expense_claims;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.expenses_require_decider() r;
  if v_paid_on > v_today then
    perform app.fail('VALIDATION', 'The payment date can''t be in the future.');
  end if;
  v_claim := app.expense_claim_lock(claim_id, v_org);
  if v_claim.state <> 'approved' then
    perform app.fail('INVALID_STATE', case v_claim.state
      when 'paid' then 'This claim is already marked paid.'
      else 'Only an approved claim can be marked paid.' end);
  end if;
  if v_paid_on < v_claim.expense_date then
    perform app.fail('VALIDATION', 'The payment date can''t be before the expense.');
  end if;
  perform set_config('app.audit_override', jsonb_build_object('action', 'paid')::text, true);
  update public.expense_claims
  set state = 'paid', paid_on = v_paid_on, paid_by = v_caller, paid_at = now()
  where id = v_claim.id;
  -- WORKFLOWS §9 "Expense claim marked paid": the member, no amount in the text (5.1).
  perform app.notify(array[v_claim.member_id], 'expense_decided', 'Expense claim paid',
    format('%s · paid on %s', app.expense_claim_words(v_claim.id), app.notify_date(v_paid_on)),
    '/leave/expenses', 'expense_claims', v_claim.id,
    jsonb_build_object('claim_id', v_claim.id, 'decision', 'paid'));
  return v_claim.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.expense_claim_submit(expense_date date, amount numeric, category_id uuid, note text, receipt_file_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_today date := app.today_ist();
  v_note text := nullif(btrim(coalesce(note, '')), '');
  v_above numeric;
  v_file public.files;
  v_id uuid;
  v_category text;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_self() r;

  if amount is null or amount <= 0 then
    perform app.fail('VALIDATION', 'Enter an amount above ₹0.');
  end if;
  if amount <> round(amount, 2) then
    perform app.fail('VALIDATION', 'Use rupees and paise: two decimals at most.');
  end if;
  if amount >= 10000000000 then
    perform app.fail('VALIDATION', 'That amount is too large.');
  end if;
  if expense_date is null then
    perform app.fail('VALIDATION', 'Pick the day of the expense.');
  end if;
  if expense_date > v_today then
    perform app.fail('VALIDATION', 'An expense can''t be in the future.');
  end if;
  if expense_date < app.expense_window_start(v_today) then
    perform app.fail('VALIDATION', 'Claims are for this month (and last month until the 5th).');
  end if;
  select li.name into v_category from public.list_items li
  where li.id = expense_claim_submit.category_id and li.org_id = v_org
    and li.list_key = 'expense_category' and li.archived_at is null;
  if v_category is null then
    perform app.fail('VALIDATION', 'Choose a category from the list.');
  end if;
  if v_note is null then
    perform app.fail('VALIDATION', 'Say what it was for.');
  end if;
  if length(v_note) > 500 then
    perform app.fail('VALIDATION', 'Keep the note under 500 characters.');
  end if;

  select s.expense_receipt_above into v_above from public.org_settings s where s.org_id = v_org;
  if receipt_file_id is null and amount > coalesce(v_above, 500) then
    v_above := coalesce(v_above, 500);
    perform app.fail('VALIDATION', 'Add a receipt photo: it''s needed above ₹'
      || case when v_above = trunc(v_above) then trunc(v_above)::text else v_above::text end || '.');
  end if;

  if receipt_file_id is not null then
    -- The checks app.files_reference_guard makes on a plain column update, here because a
    -- security definer function passes that guard (app.in_transition()).
    select f.* into v_file from public.files f where f.id = expense_claim_submit.receipt_file_id for update;
    if v_file.id is null or v_file.org_id <> v_org then
      perform app.fail('NOT_FOUND', 'This file does not exist.');
    end if;
    if v_file.uploaded_by is distinct from v_caller then
      perform app.fail('FORBIDDEN', 'Only the person who uploaded a file can attach it.');
    end if;
    if v_file.status <> 'ready' then
      perform app.fail('INVALID_STATE', 'The upload has not finished.');
    end if;
    if v_file.archived_at is not null then
      perform app.fail('INVALID_STATE', 'This file was replaced. Upload it again.');
    end if;
    if v_file.created_at <= now() - interval '6 days' then
      perform app.fail('INVALID_STATE', 'This upload has expired. Upload the file again.');
    end if;
    if v_file.preview_of is not null then
      perform app.fail('VALIDATION', 'Attach the original, not its preview.');
    end if;
    if v_file.mime not in ('image/png', 'image/jpeg', 'image/webp') then
      perform app.fail('VALIDATION', 'A receipt is a PNG, JPEG or WebP photo.');
    end if;
    if app.file_reference_count(v_file.id) > 0 then
      perform app.fail('CONFLICT', 'This file is already used elsewhere. Upload it again.');
    end if;
  end if;

  perform set_config('app.audit_override', jsonb_build_object('action', 'submitted')::text, true);
  insert into public.expense_claims (member_id, expense_date, amount, category_id, note, receipt_file_id)
  values (v_caller, expense_date, amount, category_id, v_note, receipt_file_id)
  returning id into v_id;
  -- WORKFLOWS §9 "Expense claim submitted": the Owner, no amount in the text (5.1).
  perform app.notify(array[app.org_owner_id(v_org)], 'expense_submitted',
    app.member_name(v_caller) || ' added an expense claim',
    app.expense_claim_words(v_id),
    '/approvals', 'expense_claims', v_id,
    jsonb_build_object('claim_id', v_id, 'member_id', v_caller));
  return v_id;
end;
$function$
;

comment on function public.expense_claim_submit(date, numeric, uuid, text, uuid) is
  'attendance.self (Admins and Staff; the Owner has no claims). The claim window: this IST month, or '
  'last month through the 5th, never a future date; an active expense_category; amount > 0 with at most'
  ' two decimals; the note required (≤ 500); a receipt required above '
  'org_settings.expense_receipt_above: a ready, unarchived PNG / JPEG / WebP original the caller '
  'uploaded less than 6 days ago and attached nowhere else. Audit action: submitted. 5.1: notifies the '
  'Owner (expense_submitted: the category, what for and the date, never the amount) through '
  'app.notify().';
