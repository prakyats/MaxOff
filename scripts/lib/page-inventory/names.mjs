// Page inventory: every name of the studio's that a page may print, with the word that stands for it.

/**
 * @param {import("./studio.mjs").Studio} studio
 * @returns {Promise<[string, string][]>}
 */
export async function namesOf({ db, orgId }) {
  const its = `org_id=eq.${orgId}`;
  /** @type {[string, string][]} */
  const names = [];
  for (const [path, column, placeholder] of /** @type {const} */ ([
    [`organizations?id=eq.${orgId}`, "name", "{studio}"],
    [`members?${its}`, "full_name", "{person}"],
    [`clients?${its}`, "name", "{client}"],
    [`clients?${its}`, "legal_name", "{client}"],
    [`client_contacts?${its}`, "name", "{contact}"],
    [`projects?${its}`, "name", "{project}"],
    [`project_items?${its}`, "title", "{deliverable}"],
    [`tasks?${its}`, "title", "{task}"],
    [`tasks?${its}`, "location", "{place}"],
    [`task_requests?${its}`, "title", "{task}"],
    [`project_templates?${its}`, "name", "{template}"],
    [`project_item_stage_list?${its}`, "name", "{stage}"],
  ])) {
    for (const row of await db.select(`${path}&select=${column}&limit=1000`))
      if (typeof row[column] === "string") names.push([row[column], placeholder]);
  }
  return names;
}
