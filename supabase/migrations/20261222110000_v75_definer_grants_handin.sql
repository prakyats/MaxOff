-- v7.5 definer audit, continued (pgTAP 205; DATA-MODEL §0a), over what main added since the audit (v5.0
-- hand-in). Expand-only: grants change, nothing is dropped or rewritten.
--
-- The rule of migration v75_definer_grants: an app helper keeps EXECUTE for the API role only while a
-- policy, view or invoker function calls it as the caller. These six are called by security definer
-- functions alone (which run as the owner), or are a trigger function, whose EXECUTE is checked only at
-- create trigger. app.upload_manager keeps it: the activity_log policy reads it.
-- service_role keeps EXECUTE on all of them.
revoke execute on function
  app.handin_can_add(p_task_id uuid),
  app.handin_file_for_change(p_file_id uuid, p_on_behalf_of uuid, p_open_only boolean),
  app.handin_on_submission(),
  app.handin_open_version(p_task_id uuid),
  app.handin_own_file(p_file_id uuid),
  app.task_type_has_handin(p_task_id uuid)
from public, anon, authenticated;
