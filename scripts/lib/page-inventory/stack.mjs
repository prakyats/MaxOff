// Page inventory: the local stack's API, the seeded people and the dates the rows are made with.
// **Local stack only:** anything else is refused.

import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";

/** @typedef {{ url: string, publishable: string, secret: string, jwt: string }} Stack `jwt`: what the local stack signs its tokens with */
/** @typedef {{ email: string, password: string }} Person */
/** @typedef {Record<string, unknown>} Row */

export const PEOPLE = /** @type {const} */ ({
  owner: { email: "owner@maxoff.local", password: "owner-local-password" },
  admin: { email: "admin@maxoff.local", password: "admin-local-password" },
  staff: { email: "staff@maxoff.local", password: "staff-local-password" },
});

const IST_MINUTES = 330;
const DAY_MS = 86_400_000;

/** This instant, from the machine's clock: business dates come from `istDay`, in India. */
// eslint-disable-next-line no-restricted-syntax -- a script on Node, outside core/time's reach
export const now = () => new Date();

/** Today in India, "2026-12-23", `days` later. */
export function istDay(days = 0, at = now()) {
  return new Date(at.getTime() + IST_MINUTES * 60_000 + days * DAY_MS).toISOString().slice(0, 10);
}
/**
 * The studio's weekly day off is always three days from now, so its week looks the same whichever day
 * the rows are made on: +3, +10, and -4, -11.
 */
export const isOff = (/** @type {number} */ days) => (((days - 3) % 7) + 7) % 7 === 0;
export const weeklyOff = () => (new Date(`${istDay()}T00:00:00Z`).getUTCDay() + 3) % 7;

/** An instant from an Indian day and clock ("18:00"). */
export function istAt(/** @type {string} */ day, /** @type {string} */ clock) {
  return new Date(`${day}T${clock}:00+05:30`).toISOString();
}

/** The service role with a member's name on it: the history then knows whose studio a row is in. */
function signed(/** @type {string} */ secret, /** @type {string} */ memberId) {
  const part = (/** @type {object} */ value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({
    role: "service_role",
    sub: memberId,
    aud: "authenticated",
    exp: 4_102_444_800, // 2100: the local stack's own secret, signed for nothing else
  })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

/**
 * The local database's scheduled jobs, on or off. Every five minutes they send alerts of their own: in one
 * reading of a few the 20th alert was gone from a page that shows 20 (24 Dec 2026). A reset turns them on again.
 * @param {boolean} on
 */
export function scheduledJobs(on) {
  const sql = `select cron.alter_job(jobid, active := ${on}) from cron.job`;
  execFileSync("pnpm", ["exec", "supabase", "db", "query", "--local", sql], {
    stdio: ["ignore", "ignore", "pipe"],
  });
}

/**
 * Straight after a reset the API may still know the database as it was halfway through the migrations:
 * a table, column or function it has not read yet. Such a request never ran, so it is asked again.
 */
const UNREAD = /"code":"PGRST(?:002|202|204|205)"/;

/**
 * The local stack's API: as a person (their own rules) or as the service role, in the name of
 * `memberId` when it is given.
 * @param {Stack} stack
 * @param {string} [memberId]
 */
export function api(stack, memberId) {
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(stack.url)) {
    throw new Error(
      `page inventory: the rows are made on the local stack only, not on ${stack.url}`,
    );
  }
  /** @type {Map<string, Promise<string>>} */
  const tokens = new Map();
  const tokenOf = (/** @type {Person} */ person) => {
    const known = tokens.get(person.email);
    if (known) return known;
    const token = fetch(`${stack.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: stack.publishable, "content-type": "application/json" },
      body: JSON.stringify(person),
    }).then(async (answer) => {
      const body = await answer.json();
      if (!answer.ok) throw new Error(`sign-in for ${person.email}: ${JSON.stringify(body)}`);
      return String(body.access_token);
    });
    tokens.set(person.email, token);
    return token;
  };
  const call = async (
    /** @type {Record<string, string>} */ auth,
    /** @type {string} */ path,
    /** @type {RequestInit} */ init,
  ) => {
    for (let tries = 1; ; tries += 1) {
      const answer = await fetch(`${stack.url}/rest/v1/${path}`, {
        ...init,
        headers: { ...auth, "content-type": "application/json", prefer: "return=representation" },
      });
      const text = await answer.text();
      if (answer.ok) return text ? JSON.parse(text) : null;
      if (!UNREAD.test(text) || tries === 80)
        throw new Error(`${init.method ?? "GET"} ${path}: ${answer.status} ${text}`);
      await new Promise((done) => setTimeout(done, 250));
    }
  };
  /** @type {Record<string, string>} */
  const service = {
    apikey: stack.secret,
    ...(memberId ? { authorization: `Bearer ${signed(stack.jwt, memberId)}` } : {}),
  };
  return {
    /** A database function, as this person. @returns {Promise<any>} */
    rpc: async (/** @type {Person} */ person, /** @type {string} */ fn, /** @type {Row} */ args) =>
      call(
        { apikey: stack.publishable, authorization: `Bearer ${await tokenOf(person)}` },
        `rpc/${fn}`,
        { method: "POST", body: JSON.stringify(args) },
      ),
    /** One row, as this person. @returns {Promise<any>} */
    insertAs: async (
      /** @type {Person} */ person,
      /** @type {string} */ table,
      /** @type {Row} */ row,
    ) =>
      (
        await call(
          { apikey: stack.publishable, authorization: `Bearer ${await tokenOf(person)}` },
          table,
          { method: "POST", body: JSON.stringify(row) },
        )
      )[0],
    /** @returns {Promise<any[]>} */
    select: (/** @type {string} */ path) => call(service, path, {}),
    /** @returns {Promise<any>} */
    insert: async (/** @type {string} */ table, /** @type {Row} */ row) =>
      (await call(service, table, { method: "POST", body: JSON.stringify(row) }))[0],
    /** Every row in one request, each with the same columns. @returns {Promise<any[]>} */
    insertAll: (/** @type {string} */ table, /** @type {Row[]} */ rows) =>
      call(service, table, { method: "POST", body: JSON.stringify(rows) }),
    /** A sign-in of its own for a made-up person; its id is the member's. @returns {Promise<string>} */
    signUp: async (/** @type {Person} */ person) => {
      const answer = await fetch(`${stack.url}/auth/v1/admin/users`, {
        method: "POST",
        headers: { ...service, "content-type": "application/json" },
        body: JSON.stringify({ ...person, email_confirm: true }),
      });
      const body = await answer.json();
      if (!answer.ok) throw new Error(`a sign-in for ${person.email}: ${JSON.stringify(body)}`);
      return String(body.id);
    },
    update: (/** @type {string} */ path, /** @type {Row} */ patch) =>
      call(service, path, { method: "PATCH", body: JSON.stringify(patch) }),
  };
}

/**
 * Times of today, from now: "running since 40 minutes" at whatever hour the rows are made, kept
 * inside today. Whole five minutes, so a page says "4:35 pm" and not "4:33".
 * @param {string} today
 */
export function clockOf(today, at = now()) {
  const step = 300_000;
  const near = (/** @type {number} */ minutes) =>
    Math.round((at.getTime() + minutes * 60_000) / step) * step;
  const iso = (/** @type {number} */ minutes, latest = "23:50") => {
    const wanted = near(minutes);
    const first = Date.parse(istAt(today, "00:10"));
    const last = Date.parse(istAt(today, latest));
    return new Date(Math.min(Math.max(wanted, first), last)).toISOString();
  };
  /** The same as an Indian clock says it: "18:35". */
  const clock = (/** @type {number} */ minutes, latest = "23:50") =>
    new Date(Date.parse(iso(minutes, latest)) + IST_MINUTES * 60_000).toISOString().slice(11, 16);
  /** So many minutes ago, last evening too: for what the app counts in minutes, not in days. */
  const ago = (/** @type {number} */ minutes) => new Date(near(-minutes)).toISOString();
  return { iso, clock, ago };
}
