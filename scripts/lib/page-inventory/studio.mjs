// Page inventory: a studio of its own. The rows live in a second organisation, with its own Owner, an
// Admin, a Crew member and their team, so nothing else in the database shows on the pages that are
// read, whatever ran there before, and nobody else sees these rows. **Local stack only.**
import { api, isOff, istAt, istDay, weeklyOff } from "./stack.mjs";

/** @typedef {import("./stack.mjs").Stack} Stack */
/** @typedef {import("./stack.mjs").Person} Person */
/** @typedef {import("./stack.mjs").Row} Row */
/**
 * @typedef {{
 *   db: ReturnType<typeof api>, orgId: string, people: { owner: Person, admin: Person, staff: Person },
 *   ids: Record<string, string>, everyone: string,
 * }} Studio `ids`: the records by what they are; `everyone`: "in.(…)", the team, for a filter
 */

const PASSWORD = "inventory-local-password";
/** Everyone, by what their day looks like. Made-up names; none is also a word a page says. */
const TEAM = /** @type {const} */ ([
  ["owner", "Ishani Kaul", "owner"],
  ["admin", "Devan Pillai", "admin"],
  ["staff", "Tara Wagle", "staff"],
  ["adminTwo", "Meher Contractor", "admin"],
  ["helper", "Anvi Kelkar", "staff"],
  ["unreachable", "Bodhi Chacko", "staff"],
  ["halfDay", "Charul Sathe", "staff"],
  ["away", "Dhruvi Sequeira", "staff"],
  ["awayToday", "Eklavya Bhosale", "staff"],
  ["askedLeave", "Falak Merchant", "staff"],
  ["busyNow", "Gargi Naronha", "staff"],
  ["busyLater", "Hriday Paranjpe", "staff"],
  ["overtime", "Ira Kudva", "staff"],
  ["absent", "Jeevan Lobo", "staff"],
  ["leftEarly", "Kiara Dhond", "staff"],
  ["proposed", "Lohit Shanbhag", "staff"],
  ["stayed", "Mishti Vaz", "staff"],
  ["onTime", "Nakul Gaitonde", "staff"],
  ["onTimeToo", "Ojas Mhatre", "staff"],
  ["noSignal", "Parth Kunder", "staff"],
  ["lateCleared", "Reva Salian", "staff"],
  // Invited and not here yet; and one who leaves the team (`days.mjs`, once their leave is booked).
  ["invited", "Sahil Tendulkar", "staff"],
  ["left", "Urvi Hegde", "staff"],
]);

/** What is written by nobody in particular is written in the Owner's name. */
export const studioApi = (/** @type {Stack} */ stack, /** @type {Record<string, string>} */ ids) =>
  api(stack, ids.owner);

/**
 * @param {Stack} stack
 * @param {string} [tag] what sets this studio's sign-ins apart from another's
 * @returns {Promise<Studio>}
 */
export async function makeStudio(stack, tag = process.hrtime.bigint().toString(36)) {
  let db = api(stack);
  const orgId = String((await db.insert("organizations", { name: "Lamp Studio" })).id);
  await db.update(`org_settings?org_id=eq.${orgId}`, { weekly_off_days: [weeklyOff()] });
  const joined = new Date(Date.parse(istAt(istDay(-400), "09:00"))).toISOString();
  /** @type {Record<string, string>} */
  const ids = {};
  /** @type {Record<string, Person>} */
  const people = {};
  for (const key of ["owner", "admin", "staff"]) {
    const person = { email: `inventory-${key}-${tag}@maxoff.local`, password: PASSWORD };
    people[key] = person;
    ids[key] = await db.signUp(person);
  }
  const titles = await db.select(
    `list_items?org_id=eq.${orgId}&list_key=eq.job_title&select=id&order=position`,
  );
  const members = await db.insertAll(
    "members",
    TEAM.map(([key, name, role], index) => ({
      ...(ids[key] ? { id: ids[key] } : { id: crypto.randomUUID() }),
      org_id: orgId,
      full_name: name,
      email: people[key]?.email ?? `inventory-${key.toLowerCase()}-${tag}@maxoff.local`,
      phone: `98450${String(20_000 + index * 137)}`,
      role,
      status: key === "invited" ? "invited" : "active",
      joined_at: key === "invited" ? null : joined,
      // Two of the leads have none: a page says so.
      job_title_id: role === "staff" ? titles[index % titles.length]?.id : null,
    })),
  );
  for (const [index, [key]] of TEAM.entries()) ids[key] = String(members[index].id);
  db = studioApi(stack, ids);
  await db.insertAll(
    "member_reachability",
    members.map(({ id }) => ({ member_id: id, org_id: orgId, state: "ok", since: joined })),
  );
  return {
    db,
    orgId,
    people: /** @type {Studio["people"]} */ (people),
    ids,
    everyone: `in.(${Object.values(ids).join(",")})`,
  };
}

/** Last month and this month until yesterday, a plain working day each: what the reports count. */
export async function makePast(/** @type {Studio} */ { db, ids }) {
  const people = TEAM.map(([key]) => key).filter((key) => key !== "owner" && key !== "invited");
  /** @type {Row[]} */
  const days = [];
  // On a month's 31st the first of the month before is 61 days ago.
  for (let back = 1; back <= 62; back += 1) {
    const day = istDay(-back);
    if (isOff(-back)) continue;
    for (const [index, key] of people.entries()) {
      const turn = (back * 7 + index * 3) % 20;
      const late = turn === 4 || turn === 11;
      const absent = turn === 7 && back > 3;
      const open = back <= 2 && index % 6 === 0;
      days.push({
        member_id: ids[key],
        work_date: day,
        state: open ? "pending_review" : "approved",
        submitted_choice: absent ? null : "present",
        proposed_by_system: absent,
        final_status: open ? null : absent ? "absent" : turn === 13 ? "half_day" : "present",
        started_at: absent ? null : istAt(day, late ? "10:40" : "09:50"),
        ended_at: absent ? null : istAt(day, turn === 9 ? "20:10" : "18:15"),
        late_minutes: late ? 40 : null,
        late_reason: late ? "The bus was late" : null,
        decided_by: open ? null : ids.owner,
        decided_at: open ? null : istAt(istDay(-back + 1), "00:30"),
        created_at: istAt(day, "09:40"),
      });
    }
  }
  await db.insertAll("attendance_days", days);
}
