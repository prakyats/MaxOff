-- v7.5 security checklist §2.3 (advisor 26 Nov 2026): the SECURITY DEFINER audit, as a catalog test.
-- A definer function runs as its owner, past RLS, so two things must hold for every one in app and
-- public, now and for every function added later:
--   1. its search_path is pinned to '' (no caller-controlled schema can shadow a name it uses);
--   2. who may EXECUTE it is an explicit decision: the API role (authenticated) only for the names
--      listed below, service_role for all but the api_only reads (main's own choice), anon and PUBLIC never.
-- A new definer function the API role can call fails here until it is added to a list on purpose
-- (v6.5's app.member_back_on, granted to authenticated by default, would have failed). Internal
-- helpers revoke it (`revoke execute ... from public, anon, authenticated`).
-- Lists are by name: every overload of a listed name gets the same answer.
begin;
select plan(8);

create temporary table definer_fn on commit drop as
  select n.nspname as schema_name, p.proname as name, p.oid,
         n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature,
         p.proconfig, p.proacl
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public') and p.prosecdef;

-- The app helpers the API role may run: RLS policies, views, invoker functions and triggers call
-- them as the caller (app is not exposed through the API, so they are reachable only from SQL).
-- Migration v75_definer_grants took 13 helpers nothing called as the caller, and the 16 definer
-- trigger functions, off this list; v75_definer_grants_handin v5.0's six (22 Dec 2026).
create temporary table api_app (name text primary key) on commit drop;
insert into api_app values
  ('attendance_require_self'), ('client_check_admin'), ('client_visible'), ('coordinator_of'),
  ('current_member'), ('current_org_id'), ('deliverables_check'), ('directory_visible_ids'),
  ('field_definition_writable'), ('file_reference_count'), ('file_visible'), ('has_permission'),
  ('is_owner'), ('is_task_assignee'), ('labelled_client_ids'), ('requests_to_decide_count'),
  ('stage_groups_check'), ('task_manager'), ('task_on_behalf_ok'), ('task_request_visible'),
  ('task_visible'),
  -- v4.5: the task's Admins, read by the activity_log policy.
  ('upload_manager'),
  -- v7.0: a create sent again (migration v70_request_keys). The *_once functions run as the caller and ask these for
  -- the key's row, which is always the caller's own (`member_id = auth.uid()`).
  ('request_claim'), ('request_done'),
  -- v5.1.3 (migration leaving_early_one_line): whether an ask's day is over, for the lists and session_bundle(), which
  -- run as the caller; the column on the API reads the row under the caller's own policies first.
  ('early_leave_over');

-- The public functions the app calls through the API (each checks its caller itself).
create temporary table api_public (name text primary key) on commit drop;
insert into api_public values
  -- v7.5 Q6: a refusal counted against the caller (migration v75_access_refusals).
  ('access_refusal_note'),
  -- v7.5: two-step sign-in (migrations v75_two_step_switch, v75_two_step_own): the caller's own sign-in, their own
  -- choice (the Owner's by its old name too), the Owner's reset, and two fields of a member's row: one answers the
  -- Owner only, one each person on their own.
  ('sign_in_status'), ('second_step_switch'), ('second_step_choose'), ('second_step_reset'), ('two_step_set_up'),
  ('two_step_offered'),
  -- v2.0.1 (main 0214c60, migration split_leave_days): a split leave request, the caller's own.
  ('leave_submit_split'),
  ('app_open_report'), ('attendance_ask_leave_early'), ('attendance_choose_leave_today'),
  ('attendance_decide'), ('attendance_end_day'), ('attendance_end_not_recorded_yesterday'),
  ('attendance_flag_overtime'), ('attendance_flag_overtime_today'), ('attendance_hours_today'),
  ('attendance_late_reason'), ('attendance_own_hours'), ('attendance_own_today'), ('attendance_start_day'),
  ('attendance_stay_until'), ('attendance_submit'), ('attendance_today_detail'), ('client_activate'),
  ('client_assign_admin'), ('client_close'), ('client_contact_archive'), ('client_contact_restore'),
  ('client_contact_set_primary'), ('client_create'), ('client_hand_over'), ('client_pause'),
  ('client_reactivate'), ('comp_leave_balance'), ('comp_leave_dates'), ('comp_leave_grant'),
  ('comp_leave_revoke'), ('cycle_carry_decide'), ('cycle_keep_extras'), ('cycle_start_next'),
  ('dashboard_not_noted'), ('dashboard_unreachable'), ('early_leave_decide'), ('early_leave_settle'), ('emails_held_today'),
  ('eod_report_preview'), ('expense_claim_decide'), ('expense_claim_mark_paid'), ('expense_claim_submit'),
  ('expense_claim_withdraw'), ('extra_work_note_decide'), ('extra_work_note_submit'), ('file_fail'),
  ('holiday_delete'), ('item_add'), ('item_add_grouped'), ('item_add_revision_round'), ('item_approve'),
  ('item_cancel'), ('item_mark_done'), ('item_reject'), ('item_reopen'), ('item_save_as_template'),
  ('item_set_close_kind'), ('item_stage_add'), ('item_stage_archive'), ('item_stage_group_add'),
  ('item_stage_group_archive'), ('item_stage_group_update'), ('item_stage_tick'), ('item_stage_update'),
  ('item_stages_group'), ('item_tick_stage'), ('item_unmark_done'), ('item_update'),
  ('items_add_stage_groups'), ('items_rename'), ('items_set_planned_date'), ('items_shift_planned_dates'),
  ('leave_decide'), ('leave_owner_cancel'), ('leave_owner_edit'), ('leave_request_change'), ('leave_submit'),
  ('leave_submit_comp'), ('leave_withdraw'), ('list_item_move'), ('member_accept_invite'),
  ('member_add_freelancer'), ('member_availability'), ('member_change_email'), ('member_deactivate'), ('member_leave'), ('member_leaving'),
  ('member_invite'), ('member_invite_employee'), ('member_invite_refresh'), ('member_reactivate'),
  ('member_self_status'), ('member_set_coordinator'), ('month_summary'), ('month_summary_hours'),
  ('notifications_mark_all_read'), ('notifications_mark_read'), ('onboarding_finish'),
  ('owner_digest_preview'), ('owner_digest_weekly_preview'), ('project_blueprint_add'),
  ('project_blueprint_add_to_cycle'), ('project_blueprint_archive'), ('project_blueprint_update'),
  ('project_cancel'), ('project_complete'), ('project_create'), ('project_create_grouped'), ('project_hold'),
  ('project_reopen'), ('project_resume'), ('project_resume_list'), ('project_save_as_template'),
  ('project_stage_add'), ('project_stage_archive'), ('project_stage_group_add'),
  ('project_stage_group_archive'), ('project_stage_group_update'), ('project_stage_update'),
  ('project_update'), ('push_status_own'), ('push_subscription_remove'), ('push_subscription_remove_own'),
  ('push_subscription_turn_on'), ('push_subscription_upsert'), ('push_subscriptions_tested'),
  ('push_test_claim'), ('reachability_overview'), ('session_login'), ('session_sign_out'),
  ('task_acknowledge'), ('task_cancel'), ('task_counts'), ('task_create'), ('task_hold'), ('task_mark_read'),
  ('task_remind'), ('task_reopen'), ('task_request_convert'), ('task_request_create'),
  ('task_request_decline'), ('task_request_withdraw'), ('task_resume'), ('task_review'),
  ('task_set_approver'), ('task_stage_move'), ('task_start'), ('task_submit_done'), ('task_type_move'),
  ('task_unread_counts'), ('task_update_assignment'), ('template_delete'), ('template_usage'),
  ('unused_delete'), ('unused_usage'),
  -- Added on main after the audit (v2.x to v4.0; merged into v7.5 on 10 Dec 2026): Owner money and
  -- month close (each checks the Owner itself), the reports' reads, exports, Drive and the rest.
  ('advance_record'), ('advance_return'), ('billing_mark'), ('billing_mark_unbilled'),
  ('billing_set_cycle_amount'), ('billing_set_project'), ('deliverables_behind'),
  ('drive_connect_complete'), ('drive_disconnect'), ('drive_status'), ('export_record'),
  ('export_state'), ('item_mark_done_and_complete'), ('item_value_set'), ('month_close'),
  ('month_close_line'), ('month_close_read'), ('month_close_reminder'), ('month_close_states'),
  ('month_correct'), ('month_snapshots_read'), ('month_summary_v2'), ('morning_message_preview'),
  ('report_admin_facts'), ('report_admin_facts_v2'), ('report_client_board_v3'),
  ('report_landing_work'), ('report_people_days'), ('report_people_days_v2'), ('report_people_v2'),
  ('report_task_delays_v2'), ('report_tasks_month'), ('report_work_waiting'),
  ('revenue_override_clear'), ('revenue_override_set'),
  -- v5.5: a pasted Google Drive link (migration v55_drive_links): each asks the one gate of its task's files.
  ('drive_link_paste'), ('drive_link_start'), ('drive_link_retry'), ('drive_link_left_out'),
  ('drive_link_put_back'), ('drive_link_not_copied'),
  -- Added on main since (v4.5 to v4.10.0; each body read on 22 Dec 2026): the upload link's member side
  -- (app.upload_guard / app.upload_link_guard: the Owner and the task's Admins; the network details the
  -- Owner alone), hand-in (app.task_actor, app.handin_own_file, app.handin_file_for_change or
  -- app.task_visible), an Admin's own clients' reports and dates (app.report_scoped_window,
  -- app.client_work_caller) and the team view (availability.view).
  ('upload_card'), ('upload_files_received'), ('upload_link_create'), ('upload_link_renew'),
  ('upload_link_secret'), ('upload_link_stop'), ('upload_uploader_erase_network'), ('upload_uploader_files'),
  ('handin_cleanup_retry'), ('handin_counts'), ('handin_file_failed'), ('handin_file_left_out'),
  ('handin_file_put_back'), ('handin_file_start'), ('handin_progress'), ('handin_versions'),
  ('task_review_files'), ('my_undated_deliverables'), ('report_my_admin_facts'), ('report_my_client_board'),
  ('member_next_booking'), ('member_people_glance'),
  -- Added on main since (each body read on 23 Dec 2026): a closed month's saved reports (the
  -- Owner's three keys, first), and MaxOff's own count of how fast screens open: a member's phone adds to it, the
  -- Owner alone reads it (reports.all).
  ('month_saved_report'), ('app_speed_add'), ('app_speed'),
  -- The same with the last 7 days (24 Dec 2026; reports.all).
  ('app_speed_recent'),
  -- The same for laptops, both in one read (24 Dec 2026).
  ('app_speed_add_laptop'), ('app_speed_devices'),
  -- The calm Settings (read on 23 Dec 2026): the emails the daily limit held back, counts only, the Owner's
  -- (settings.manage); an Admin gets no row, Crew are refused.
  ('emails_held_back'),
  -- v7.2 (24 Dec 2026): a person's own note that Start day found no signal (attendance.self, their own day);
  -- the Owner's Clear Late and Stay until for a day ahead (each asks app.attendance_require_decider first).
  ('attendance_note_offline_try'), ('attendance_clear_late'), ('attendance_stay_plan_set'),
  ('attendance_stay_plan_move'), ('attendance_stay_plan_clear'), ('attendance_stay_plans_ahead');

select cmp_ok((select count(*) from definer_fn), '>=', 300::bigint,
  'the audit saw the definer functions');

select is(
  (select coalesce(array_agg(signature order by signature), '{}') from definer_fn
    where not coalesce(proconfig, '{}') @> array['search_path=""']),
  '{}'::text[],
  'every definer function in app and public pins search_path to empty');

select is(
  (select coalesce(array_agg(signature order by signature), '{}') from definer_fn
    where has_function_privilege('anon', oid, 'execute')
       or exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', 0::oid))) a
                   where a.grantee = 0 and a.privilege_type = 'EXECUTE')),
  '{}'::text[],
  'no definer function is executable by anon or PUBLIC');

-- The deliberate exceptions (main, v3.0 to v4.10; the advisor approved the list on 10 Dec 2026): the
-- reports' reads, the exports' record, Drive's connection functions and the upload link's member side are
-- for a signed-in person only, and their own pgTAP files (144, 155, 158-160, 174-177, 182-184) assert that
-- service_role may not call them.
create temporary table api_only (name text primary key) on commit drop;
insert into api_only values
  ('drive_connect_complete'), ('drive_disconnect'), ('drive_status'), ('export_record'),
  ('export_state'), ('report_admin_facts'), ('report_admin_facts_v2'), ('report_client_board_v3'),
  ('report_landing_work'), ('report_people_days'), ('report_people_days_v2'), ('report_people_v2'),
  ('report_task_delays_v2'), ('report_tasks_month'), ('report_work_waiting'),
  -- v3.14 to v4.5 since (22 Dec 2026; asserted by pgTAP 182, 183 and 184): an Admin's own clients' reports
  -- and undated deliverables, and the upload link's member side.
  ('my_undated_deliverables'), ('report_my_admin_facts'), ('report_my_client_board'), ('upload_card'),
  ('upload_files_received'), ('upload_link_create'), ('upload_link_renew'), ('upload_link_secret'),
  ('upload_link_stop'), ('upload_uploader_erase_network'), ('upload_uploader_files'),
  -- 23 and 24 Dec 2026 (asserted by pgTAP 233, 234, 260 and 261): the count of how fast screens open.
  ('app_speed_add'), ('app_speed'), ('app_speed_recent'), ('app_speed_add_laptop'), ('app_speed_devices');

select is(
  (select coalesce(array_agg(signature order by signature), '{}') from definer_fn
    where not has_function_privilege('service_role', oid, 'execute')
      and not (schema_name = 'public' and name in (select name from api_only))),
  '{}'::text[],
  'service_role may execute every definer function but the api_only ones');

select set_eq(
  $$select distinct name from definer_fn
     where schema_name = 'app' and has_function_privilege('authenticated', oid, 'execute')$$,
  $$select name from api_app$$,
  'the app definer functions the API role may run are exactly the api_app list');

select set_eq(
  $$select distinct name from definer_fn
     where schema_name = 'public' and has_function_privilege('authenticated', oid, 'execute')$$,
  $$select name from api_public$$,
  'the public definer functions the API role may run are exactly the api_public list');

-- Every overload of a listed name answers the same (no service-only twin of an API function).
select is(
  (select coalesce(array_agg(signature order by signature), '{}') from definer_fn f
    where ((f.schema_name = 'app' and f.name in (select name from api_app))
        or (f.schema_name = 'public' and f.name in (select name from api_public)))
      and not has_function_privilege('authenticated', f.oid, 'execute')),
  '{}'::text[],
  'every overload of a listed function is executable by the API role');

-- The internal jobs stay off the API: a sample the job runners rely on.
select is(
  (select coalesce(array_agg(signature order by signature), '{}') from definer_fn
    where schema_name = 'public'
      and name in ('bootstrap_owner', 'email_claim', 'push_claim', 'file_complete', 'digest_daily')
      and has_function_privilege('authenticated', oid, 'execute')),
  '{}'::text[],
  'the job and service functions are not executable by the API role');

select * from finish();
rollback;
