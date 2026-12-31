-- pgTAP for the 0.2 base migration. Run with `pnpm db:test` (needs the local stack running).
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Extensions and schema ------------------------------------------------------------------
select has_extension('pg_cron', 'pg_cron is installed');
select has_extension('pg_net', 'pg_net is installed');
select has_schema('app', 'the app schema exists');
select has_function('app', 'set_updated_at', array[]::text[], 'app.set_updated_at() exists');
select has_function('app', 'to_ist_date', array['timestamp with time zone'], 'app.to_ist_date(timestamptz) exists');
select has_function('app', 'today_ist', array[]::text[], 'app.today_ist() exists');
select has_function('app', 'fail', array['text', 'text'], 'app.fail(text, text) exists');

-- IST boundaries (IST = UTC + 05:30, so the IST day starts at 18:30 UTC the evening before)
select is(app.to_ist_date('2026-09-21 18:29:59+00'), date '2026-09-21', '18:29:59 UTC is still 21 Sep in IST');
select is(app.to_ist_date('2026-09-21 18:30:00+00'), date '2026-09-22', '18:30:00 UTC is already 22 Sep in IST');
select is(app.to_ist_date('2026-09-30 18:30:00+00'), date '2026-10-01', 'the month rolls over at 18:30 UTC');
select is(app.to_ist_date('2026-12-31 18:29:59+00'), date '2026-12-31', 'the year holds until 18:29:59 UTC');
select is(app.to_ist_date('2026-12-31 18:30:00+00'), date '2027-01-01', 'the year rolls over at 18:30 UTC');
select is(app.to_ist_date('2026-09-21 23:59:59+05:30'), date '2026-09-21', 'an IST-offset literal keeps its date');
select is(app.to_ist_date('2026-09-21 00:00:00+05:30'), date '2026-09-21', 'IST midnight belongs to the new day');
select is(app.to_ist_date(null), null, 'null in, null out');
select is(app.today_ist(), app.to_ist_date(now()), 'today_ist() follows to_ist_date(now())');

-- updated_at trigger ---------------------------------------------------------------------
create temporary table t_updated (
  id int primary key,
  name text,
  updated_at timestamptz not null default '2000-01-01 00:00:00+00'
);
create trigger set_updated_at before update on t_updated
  for each row execute function app.set_updated_at();
insert into t_updated (id, name) values (1, 'a');
select is((select updated_at from t_updated where id = 1), '2000-01-01 00:00:00+00'::timestamptz,
  'insert leaves the default alone');
update t_updated set name = 'b' where id = 1;
select is((select updated_at from t_updated where id = 1), now(),
  'update stamps updated_at with the transaction time');
update t_updated set name = 'c', updated_at = '1999-01-01 00:00:00+00' where id = 1;
select is((select updated_at from t_updated where id = 1), now(),
  'a manual updated_at value is overridden');

-- app.fail -------------------------------------------------------------------------------
select throws_ok(
  $$ select app.fail('INVALID_STATE', 'This task is already completed') $$,
  'P0001', 'INVALID_STATE', 'fail raises P0001 with the code as the message');
select throws_ok(
  $$ select app.fail('FORBIDDEN') $$,
  'P0001', 'FORBIDDEN', 'fail works without a detail');

create function pg_temp.fail_detail() returns text language plpgsql as $$
declare d text;
begin
  perform app.fail('INVALID_STATE', 'This task is already completed');
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end;
$$;
select is(pg_temp.fail_detail(), 'This task is already completed',
  'fail passes the human reason as the error detail');

-- Grants ---------------------------------------------------------------------------------
select ok(has_schema_privilege('authenticated', 'app', 'usage'), 'authenticated may use app');
select ok(has_schema_privilege('service_role', 'app', 'usage'), 'service_role may use app');
select ok(not has_schema_privilege('anon', 'app', 'usage'), 'anon may not use app');
-- Self-enforcing for every function ever added to `app` (DATA-MODEL §0a): authenticated and
-- service_role may execute, anon and public may not.
-- Exception (2.1): internal writers and cross-member readers that only security definer
-- functions call (they run as the owner and need no grant). The API role must NOT hold them.
create temporary table app_internal (name text primary key);
insert into app_internal values
  -- Leaving list: who may still check a task.
  ('is_active_admin'), ('leaving_busy'),
  ('attendance_event'), ('attendance_apply_leave'), ('attendance_release_leave'),
  ('leave_covering'), ('leave_overlaps'),
  -- 2.2
  ('leave_supersede_gate'), ('leave_clash'), ('leave_clash_label'),
  -- 2.5: the jobs (pg_cron runs them as postgres) and the day opener they share with touch
  ('attendance_open_day'), ('absent_check'),
  -- 3b.1: the 00:00 end-not-recorded job and the 20:30 reminder list (service_role only)
  ('end_not_recorded'), ('end_day_reminder_due'),
  -- 3b.2: the settle between a comp leave request and its credits
  ('comp_credit_settle'),
  -- 3b.3: a claim row locked inside the expense functions
  ('expense_claim_lock'), ('expense_claim_words'),
  -- 3b review: the org's End day cutoff (read inside the attendance functions) and the holidays
  -- trigger that gives comp leave credits back
  ('end_day_cutoff'), ('holiday_release_comp'),
  -- 3c review: the oldest-first draw the Owner's comp leave routes share
  ('comp_credit_draw'),
  -- 4A: the freelancer and task helpers the transition functions call (service_role only)
  ('coordinator_eligible'), ('next_position'), ('task_require_creator'), ('task_lock'),
  ('task_actor'), ('task_assignee_check'), ('task_check_fields'), ('task_record_warnings'),
  -- 4C: a task request row locked inside the request functions
  ('task_request_lock'),
  -- 5.1: app.notify() and the helpers the retrofitted transition functions and jobs call
  ('notify'), ('org_owner_id'), ('member_name'), ('notify_date'), ('notify_when'), ('notify_span'),
  ('task_people'), ('notify_leave_owner'), ('notify_leave_member'), ('coordinator_link'),
  ('end_day_reminder'),
  -- 5.1 review (M1): a comment's recipients kept to the people who can still see the task
  ('task_visible_to'),
  -- Phase 4 review: the reminder rules' bounds task_create and task_update_assignment share, and the
  -- route's rule and move (Kickoff 4 decision 34)
  ('task_check_reminders'), ('task_approver_on_task'), ('task_skip_admin_step'),
  -- 5.2: the dispatcher's backoff (its functions are public, service_role only, for PostgREST)
  ('push_backoff'),
  -- 5A review fixes: the local-only switches (app.local_flags), read inside definer functions
  ('local_flag'),
  -- 5.3: the reminders (service_role only; reminder_rules_valid is the CHECK constraints', so it
  -- keeps the API grant)
  ('reminder_offset'), ('task_reminder_rules'), ('task_arm_reminders'), ('tasks_reminders_trigger'),
  ('reminder_paused'), ('reminder_resume_at'), ('reminder_in'), ('reminders_tick'), ('reminders_backfill'),
  -- 5.3 (owner 2026-10-03): the staging dry run's acknowledgement counts
  ('reminders_backfill_ack_preview'),
  -- 5B slice 7: the Owner digest's payload and its plain-text lines (digest_daily and
  -- owner_digest_preview are public: the job's and the Owner's)
  ('owner_digest_payload'), ('owner_digest_text'),
  -- 5B 5.4: reachability's classification, its live list and the alert's words (reachability_check
  -- and reachability_overview are public: the job's and the Settings screen's)
  ('reachability_state'), ('reachability_live'), ('reachability_reason'),
  -- 5B 5.5: why a member's notifications band shows (push_status_own is public: the layout's read)
  ('push_band'),
  -- 5.5 owner answers (2026-10-06): the subscribe behind push_subscription_upsert (automatic) and
  -- push_subscription_turn_on (a tap), which differ only in whether a removed device comes back
  ('push_subscription_save'),
  -- 6.5: the end-of-day report's builder, its zero check, its notification line and its job, and
  -- the weekly digest's builder, zero check and lines (eod_report_preview, digest_weekly and
  -- owner_digest_weekly_preview are public: the Owner's reads and the job's)
  ('eod_report_payload'), ('eod_report_zero'), ('eod_report_text'), ('eod_report'),
  ('digest_weekly_payload'), ('digest_weekly_zero'), ('digest_weekly_text'),
  -- 6B2 (decision 24 amended): yesterday's unended days at a moment (attendance_end_not_recorded_yesterday
  -- is public: the Owner's read)
  ('attendance_unended_yesterday'),
  -- 7A: client work's internal helpers (the custom-field check, the caller and the locks, the text and
  -- position checks, the project link, the start, the cycle's creation and settling, the live count,
  -- the lifecycle notification) and the nightly cycle job; the client-work functions are public
  ('custom_fields_check'), ('client_work_caller'), ('project_lock'), ('item_lock'),
  ('project_check_writable'), ('client_work_text'), ('client_work_position'), ('project_link'),
  ('project_mark_started'), ('cycle_refresh'), ('cycle_create'), ('project_client'),
  ('cycle_live_items'), ('client_work_next_position'), ('project_lifecycle_notify'), ('cycle_generate'),
  -- 7A: the unfinished-items prompt's job and its one recipient rule (issue #56 Q2)
  ('cycle_close_prompt'), ('cycle_close_prompt_recipient'),
  -- Kickoff 7 amendment C E1-E3: the client-work notices and escalations job, its overdue-list link
  -- and its body list
  ('client_work_alerts'), ('client_items_overdue_link'), ('client_work_alert_lines'),
  -- Q4 (a): the item list into a cycle a carry made while its client was not Active
  ('cycle_copy_item_list'),
  -- Amendment C Q8-Q11: the 08:00 IST of a moment, E1's overdue items with their basis, and the
  -- trigger that stamps an item's return to open
  ('client_work_morning'), ('client_items_overdue'), ('project_items_reopened_at'),
  -- The 7A review of d9caeab: the triggers that arm an item's overdue notice and a project's missed
  -- delivery (M1), and E2's cycles with their last notice, shared by the job and the prompt (L1)
  ('project_items_overdue_armed_at'), ('projects_delivery_armed_at'), ('cycle_undecided_due'),
  -- The owner's E1 rule (once per item and planned date): E1's overdue items with their basis and the
  -- moment a notice may go (app.client_items_overdue stays, read by nothing, expand-only)
  ('client_items_overdue_due'),
  -- Amendment C timing answers Q12-Q13 (advisor 2026-10-08): the trigger that arms a cycle's "cycle
  -- ready" notice and the morning window every scheduled client-work send waits for
  ('project_cycles_ready_armed_at'), ('client_work_send_window'),
  -- Amendment D2 (owner 2026-10-09): stages per item: the project's defaults, checked names, a new
  -- item's stages and a carried item's, and the item stage functions' lock, find and name check
  ('project_default_stages'), ('client_work_stage_names'), ('item_stage_list_init'), ('item_stage_list_copy'),
  ('item_stage_item'), ('item_stage_find'), ('item_stage_name_free'),
  -- The 7B rework's review fixes (2026-10-09): a project's default stage names, once each
  ('project_stage_name_free'),
  -- 6b Release 1 (2026-10-15): stage groups: the project's default groups, a new item's grouped stages,
  -- a group found by its label on the defaults and on an item, and the key before the first named group
  ('project_default_stage_groups'), ('item_stage_list_init_groups'), ('project_stage_group_find'),
  ('item_stage_group_find'), ('stage_group_key_before'),
  -- The review's L2 (migration client_work_stage_groups_fixes): a row's groups, read by functions only
  ('stage_groups_of'),
  -- P2 item 5 (migration p2_db_memory): pg_cron's own run log kept to 7 days (pgTAP 80)
  ('cron_history_trim'),
  -- 6b Release 2 D2 (migration client_work_bulk_and_rounds): the bulk edits' checked, locked
  -- selection and a cycle's extra deliverables, read by functions only
  ('client_work_bulk_items'), ('cycle_extras'),
  -- v1.8 V0: B1's one time format for bodies and messages (migration b1_one_time_format) and B7's
  -- key between two stages (migration b7_revision_round_position), used by functions only
  ('ist_time'), ('wall_time'), ('position_between'),
  -- v1.8 V5a 6b: the Owner-only Delete's caller check, a template's usage and its name for the
  -- delete (migration v5_owner_delete; template_usage, template_delete and holiday_delete are public)
  ('owner_delete_caller'), ('template_usage_of'), ('template_name_for_delete'),
  -- v1.8 V5a 6c: the Delete of what was never used: the target's name, the reference check and its
  -- history part (migration v5_owner_delete_unused; unused_usage and unused_delete are public)
  ('unused_delete_target'), ('unused_reference_found'), ('unused_history_found'),
  -- v1.9 W3: the approval reminders' job, its quiet-hours test and its "2 days" (migration
  -- approval_reminders, pgTAP 120), run by pg_cron only
  ('approval_reminders'), ('in_quiet_hours'), ('approval_waited'),
  -- v1.9 W0: a member's working hours for a date, the reminders tick and the half check (migration
  -- working_hours, pgTAP 121)
  ('attendance_hours'), ('attendance_hours_on'), ('attendance_hours_tick'), ('leave_half_check'),
  -- v1.9 W0 review: the working-hours functions' clock (migration w0_test_clock, pgTAP 121)
  ('now'),
  -- v1.9 W7: On hold's guard trigger and the deliverables a project's resume settles (migration on_hold,
  -- pgTAP 127)
  ('on_hold_guard'), ('project_resume_items'),
  -- 9.1: the money triggers and the Owner functions' own checks (migration money_tables, pgTAP 144)
  ('item_billing_mark_added'), ('cycle_billing_copy_amount'), ('money_check'), ('cycle_explicit_total'),
  -- v3.5 U2: the month snapshot's builder and the first priced month, called only inside month_close (and
  -- U3's functions), never by authenticated (migration v35_month_close, pgTAP 161)
  ('month_snapshot_build'), ('first_priced_month'),
  -- v3.5 U3: a document without its names, "Changed since close" and the waiting list, called only inside
  -- month_correct and month_close_read (migration v35_month_correct, pgTAP 162-163)
  ('month_snapshot_figures'), ('month_revenue_changes'), ('month_waiting'),
  -- v3.5 U6: the reminder's months and words, called only inside month_close_reminder() and the weekly
  -- digest (migration v35_month_reminder, pgTAP 167)
  ('month_close_reminder'), ('month_close_reminder_line'),
  -- v7.5 definer audit (migration v75_definer_grants, pgTAP 205): helpers only definer functions
  -- call, and the definer trigger functions
  ('admin_client_ids'), ('attendance_require_decider'), ('directory_visible'),
  ('expenses_require_decider'), ('field_definition_has_values'), ('is_approving_admin'),
  ('is_working_day'), ('lock_client_for_edit'), ('project_visible'), ('push_endpoint_valid'),
  ('require_client_manager'), ('require_team_manager'), ('stage_group_label'),
  ('audit_row_change'), ('client_work_custom_fields_guard'), ('clients_after_insert'),
  ('create_org_settings'), ('field_definitions_guard'), ('files_archive_replaced'),
  ('member_coordinators_task_route'), ('members_client_admin_guard'), ('members_job_title_guard'),
  ('members_task_route'), ('seed_org_lists'), ('seed_org_stage_presets'), ('seed_org_task_types'),
  ('task_comments_notify'), ('task_custom_fields_guard'), ('tasks_template_check'),
  -- the same audit over v5.0's helpers (migration v75_definer_grants_handin, pgTAP 205)
  ('handin_can_add'), ('handin_file_for_change'), ('handin_on_submission'), ('handin_open_version'),
  ('handin_own_file'), ('task_type_has_handin'),
  -- Month close keeps every report (22 Dec 2026): the three saved reports' builder and who moved since the
  -- close, called only inside month_close, month_correct and month_close_read (migration
  -- month_close_saves_reports, pgTAP 220)
  ('month_snapshot_reports'), ('month_report_changes'),
  -- v2.0.1: per-half leave conflicts, their message and label, the two halves of a date and the
  -- day settled from them (migration split_leave_days, pgTAP 150)
  ('leave_conflict'), ('leave_conflict_message'), ('leave_label'), ('leave_halves'),
  ('attendance_settle_halves'),
  -- v3.13: the pay-day reminder's due day and the 08:00 job itself, service_role only (pg_cron)
  -- (migration v313_pay_day_reminder, pgTAP 180-181)
  ('expense_pay_day_due'), ('expense_pay_day_reminder'),
  -- v4.5: the upload link's internal helpers (who is told, the member guards, the link stop the task
  -- functions share, the text cleaning, the token's link, the uploader's own file) and its daily
  -- housekeeping job (migrations upload_links and upload_links_public, pgTAP 182); app.upload_manager
  -- keeps the API grant (the activity_log policy reads it)
  ('upload_recipients'), ('upload_guard'), ('upload_link_guard'), ('upload_stop_link'),
  ('upload_can_make_link'), ('upload_clean'), ('upload_fold'), ('upload_clean_path'), ('upload_size_text'),
  ('upload_device_label'), ('upload_public_link'), ('upload_own_file'), ('upload_housekeeping'),
  -- v3.16 "Dates first": the 08:00 job's own helpers, service_role only: a working day of a given
  -- organisation and the working days between two dates (a job has no caller, so no
  -- app.current_org_id), and the undated deliverables of an organisation (it reads past RLS; the API
  -- reaches it only through my_undated_deliverables, filtered to the caller) (migration
  -- v316_dates_first, pgTAP 184)
  ('org_is_working_day'), ('org_working_days_after'), ('undated_deliverables'),
  -- v6.5: the day someone on leave is back (migration v65_team_view_reads, pgTAP 192), read by
  -- member_people_glance() only, as app.leave_covering
  ('member_back_on'),
  -- v5.5 "One Uploads place" (migration uploads_one_place, pgTAP 210): the one rule for who may add files
  -- and which way, who acts on a file, what Mark done waits for, and what came by the upload link (it
  -- holds outside people's names, so only handin_versions asks it, for the task's Admins)
  ('upload_way'), ('handin_actor'), ('handin_waits_for'), ('handin_on_its_way'), ('handin_link_files'), ('handin_space_held'), ('upload_was_gone'),
  -- v5.5 pasted Drive links (migration v55_drive_links, pgTAP 212): the copier's own steps and words, called
  -- by its functions, by the watch inside Postgres (pg_cron) and by the rule above; none is a member's
  ('drive_can_copy'), ('drive_link_words'), ('drive_link_history'), ('drive_link_for_change'), ('drive_link_back'),
  ('drive_link_held'), ('drive_link_told'), ('drive_link_person'), ('drive_link_notice'), ('drive_link_fails'),
  ('drive_copy_left'), ('drive_room'), ('drive_link_counted'), ('drive_link_finished'), ('drive_link_idle'),
  ('drive_top_name'), ('drive_link_limited'), ('drive_link_late'), ('drive_links_on_task'), ('drive_links_watch'),
  ('drive_link_anew'), ('drive_link_settles'), ('drive_on_its_way'), ('drive_name'), ('drive_arrived'), ('drive_item_keeps'),
  ('drive_link_why'), ('drive_link_forgets'),
  -- and in a hand-in (migration v55_drive_links_handed_in, pgTAP 213): what Mark done waits for, when a version
  -- was all there, the trigger that keeps tasks.copying_since, and a version's links as handin_versions reads them
  ('drive_links_wait_for'), ('drive_links_judged_at'), ('drive_links_copying'), ('drive_links_read'), ('drive_copying_on'),
  ('drive_copying_since'),
  ('upload_files_place'),
  -- v7.5: the limits on write, trigger functions nobody calls (migration v75_write_limits, pgTAP 202)
  ('write_texts'), ('write_dates'), ('write_comment_pace'),
  -- v7.5: two-step sign-in's rule, read by the two helpers and sign_in_status() only, a new person's trigger, the
  -- app that goes with somebody's own off, and the two written steps (migrations v75_two_step_switch and
  -- v75_two_step_own, pgTAP 207-208); and what the helpers ask when one of a member's two columns is set (migration v75_two_step_helpers)
  ('signed_in_at'), ('sign_in_owed'), ('members_second_step'), ('second_step_app_gone'), ('second_step_recover'), ('second_step_all_off'),
  ('session_counts'),
  -- v5.5 (ADR-0020): the shared half of drive_connect_complete's two signatures, which run as its owner
  -- (migration drive_two_google_apps, pgTAP 211)
  ('drive_connect_store'),
  -- v7.2: whether a Stay until set ahead counts on a person's date (migration v72_stay_until_any_day, pgTAP 252):
  -- it says whether somebody is on leave, so only the attendance functions ask, as app.leave_covering
  ('stay_plan_not_used'), ('stay_plan_rule'),
  -- what setting and moving one share; it trusts its caller
  ('stay_plan_put'),
  -- App speed (migration app_speed_laptops, pgTAP 260): what the phones' and the laptops' functions share; they ask
  -- who is calling, these trust them
  ('app_speed_counted'), ('app_speed_of'),
  -- v5.1.3: the one writer of an ask to leave early approved or corrected (migration leaving_early_one_line, pgTAP
  -- 281); it trusts its caller, attendance_decide or early_leave_decide
  ('early_leave_settle');
  -- 3c.1 (contract migration): attendance_logout and logout_not_recorded are gone with the 2.x gate.
select is(
  (select count(*) from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname not in (select name from app_internal)
      and (   has_function_privilege('anon', p.oid, 'execute')
           or not has_function_privilege('authenticated', p.oid, 'execute')
           or not has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint,
  'every app function: authenticated and service_role may execute, anon may not');
select is(
  (select count(*) from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in (select name from app_internal)
      and (   has_function_privilege('anon', p.oid, 'execute')
           or has_function_privilege('authenticated', p.oid, 'execute')
           or not has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint,
  'the internal helpers: service_role only, never the API role');
select is((select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace
             and p.proname in (select name from app_internal)), 272::bigint,
  'the internal helper list matches what exists');
select cmp_ok((select count(*) from pg_proc where pronamespace = 'app'::regnamespace), '>=', 4::bigint,
  'the grant check saw the app functions');

select * from finish();
rollback;
