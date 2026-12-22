/**
 * How CI cuts the Playwright suite over its regular shards (ci-balance, owner 22 Dec 2026: "if
 * there's still a way to reduce the test run time on GitHub, implement that"). Playwright's own
 * `--shard` splits by the number of tests, and a test takes anything from 0.1 s to 10 s: the
 * longest shard ran 16 minutes beside others at 8. This splits by measured time instead
 * (`e2e/shard-timings.json`). Pure, so every rule is unit-tested (`tests/ci-shards.test.ts`);
 * `scripts/ci-shards.mjs` feeds it the real suite and Playwright runs the result.
 *
 * - **What is split comes from the suite, never from the timings.** The units are the spec files of
 *   every project that is neither `setup` nor serial, exactly as `playwright test --list` reports
 *   them. The timings only weigh them: a new spec file is estimated from its number of tests and
 *   still lands in a shard, and a deleted one is ignored.
 * - **The suite's order is kept, only the cuts move.** The units stay in the order Playwright runs
 *   them (project, then file) and each shard is one unbroken stretch of it, as `--shard` made it.
 *   The specs of a shard share one database, so a free repacking would put almost every file
 *   beside new neighbours, and again at each new timing, for about 11 s less (measured on 8 runs).
 * - **Whole files.** A file is never cut, so its `beforeAll` runs once.
 */

/** Runs first in every shard, as the dependency of the projects that need the sign-ins. */
export const SETUP_PROJECT = "setup";

/** `phone-inp.spec`'s limit for a tap (its `MAX_INP_MS`), for the summary's words only. */
export const MAX_TAP_MS = 200;

/** Never sharded: each runs alone, in its own step or shard of ci.yml (tests/ci-shards.test.ts). */
export const SERIAL_PROJECTS = [
  "owner-bulk",
  "push-cron",
  "working-hours",
  "working-hours-375",
  "working-hours-430",
];

/** What the last regular shard runs after its share: owner-bulk (8 s), then push-cron (13 s). */
export const AFTER_LAST_SECONDS = 21;

/**
 * No shard runs the first file before the second: the people and work `dashboards.spec.ts` leaves
 * behind overflow Today at 200 % text, which `mobile.spec.ts` and `launch.spec.ts` measure
 * (docs/IDEAS.md). Remove a pair once its leftover is fixed.
 */
export const NEVER_BEFORE = [
  ["dashboards.spec.ts", "mobile.spec.ts"],
  ["dashboards.spec.ts", "launch.spec.ts"],
];

/**
 * @typedef {{ project: string, file: string, tests: number }} Unit One spec file in one project.
 * @typedef {Record<string, Record<string, number>>} Seconds Measured seconds, by project and file.
 * @typedef {{ file?: string, specs?: { file: string, tests: { projectName: string, results?: unknown[] }[] }[], suites?: Suite[] }} Suite
 * @typedef {{ config: { projects: { name: string }[] }, suites: Suite[], errors?: unknown[] }} Report
 *   Playwright's JSON report, of `--list` or of a run.
 */

/** @param {{ project: string, file: string }} unit */
const nameOf = (unit) => `[${unit.project}] › ${unit.file}`;

/**
 * Every spec file of every project in the report, with its number of tests, in the order
 * Playwright runs them: the config's projects, then the file names.
 * @param {Report} report
 * @param {(test: { results?: unknown[] }) => boolean} [counts]
 * @returns {Unit[]}
 */
export function unitsOf(report, counts = () => true) {
  const order = report.config.projects.map((project) => project.name);
  /** @type {Map<string, Unit>} */
  const units = new Map();
  /** @param {Suite} suite */
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (!counts(test)) continue;
        const unit = { project: test.projectName, file: spec.file, tests: 0 };
        const known = units.get(nameOf(unit)) ?? unit;
        known.tests += 1;
        units.set(nameOf(unit), known);
      }
    }
    for (const inner of suite.suites ?? []) visit(inner);
  };
  for (const suite of report.suites) visit(suite);
  return [...units.values()].sort(
    (a, b) =>
      order.indexOf(a.project) - order.indexOf(b.project) ||
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
  );
}

/**
 * The units the regular shards share: every project but `setup` and the serial ones, so a new
 * project is sharded unless it is declared serial.
 * @param {Report} report
 */
export function shardedUnits(report) {
  const apart = new Set([SETUP_PROJECT, ...SERIAL_PROJECTS]);
  return unitsOf(report).filter((unit) => !apart.has(unit.project));
}

/**
 * Each unit's seconds: measured, or for a file with no timing its number of tests at the average
 * of the measured ones.
 * @param {Unit[]} units
 * @param {Seconds} timings
 */
export function secondsOf(units, timings) {
  const measured = units.map((unit) => timings[unit.project]?.[unit.file]);
  let seconds = 0;
  let tests = 0;
  units.forEach((unit, i) => {
    if (measured[i] === undefined) return;
    seconds += measured[i];
    tests += unit.tests;
  });
  const average = tests > 0 ? seconds / tests : 1;
  return units.map((unit, i) => measured[i] ?? unit.tests * average);
}

/**
 * The first unit a shard ending before `to` may start at, for every `to` (NEVER_BEFORE).
 * @param {Unit[]} units
 */
function earliestStarts(units) {
  const earliest = [0];
  units.forEach((unit, at) => {
    let start = earliest[at] ?? 0;
    for (const [first, second] of NEVER_BEFORE) {
      if (unit.file !== second) continue;
      start = Math.max(start, units.findLastIndex((u, i) => i < at && u.file === first) + 1);
    }
    earliest.push(start);
  });
  return earliest;
}

/**
 * Cuts the units into `shards` unbroken stretches with the least sum of squared seconds: the
 * evenest split the order allows, the last shard's own steps counted in.
 * @param {Unit[]} units
 * @param {Seconds} timings
 * @param {number} shards
 * @returns {{ units: Unit[], seconds: number }[]}
 */
export function splitUnits(units, timings, shards) {
  const upTo = [0];
  for (const seconds of secondsOf(units, timings)) upTo.push((upTo.at(-1) ?? 0) + seconds);
  const earliest = earliestStarts(units);
  /** @param {number} from @param {number} to @param {number} shard */
  const load = (from, to, shard) =>
    (upTo[to] ?? 0) - (upTo[from] ?? 0) + (shard === shards ? AFTER_LAST_SECONDS : 0);

  // best[to]: the least cost of the first `shard` shards holding the first `to` units.
  let best = [0, ...units.map(() => Infinity)];
  /** @type {number[][]} */
  const cuts = [];
  for (let shard = 1; shard <= shards; shard += 1) {
    const next = best.map(() => Infinity);
    const cut = best.map(() => -1);
    for (let to = shard; to <= units.length; to += 1) {
      for (let from = Math.max(shard - 1, earliest[to] ?? 0); from < to; from += 1) {
        const cost = (best[from] ?? Infinity) + load(from, to, shard) ** 2;
        if (cost < (next[to] ?? Infinity)) {
          next[to] = cost;
          cut[to] = from;
        }
      }
    }
    best = next;
    cuts.push(cut);
  }
  if (!Number.isFinite(best[units.length])) {
    throw new Error(
      `${units.length} spec files cannot be split into ${shards} shards that each hold one and keep the NEVER_BEFORE pairs apart.`,
    );
  }

  /** @type {{ units: Unit[], seconds: number }[]} */
  const split = [];
  let to = units.length;
  for (let shard = shards; shard >= 1; shard -= 1) {
    const from = cuts[shard - 1]?.[to] ?? 0;
    split.unshift({ units: units.slice(from, to), seconds: load(from, to, shard) });
    to = from;
  }
  assertWhole(
    units,
    split.map((shard) => shard.units),
  );
  return split;
}

/**
 * Refuses a split that leaves a spec file out, runs one twice or leaves a shard empty.
 * @param {Unit[]} units
 * @param {Unit[][]} split
 */
export function assertWhole(units, split) {
  const placed = split.flat().map(nameOf);
  const twice = placed.filter((name, i) => placed.indexOf(name) !== i);
  const missing = units.map(nameOf).filter((name) => !placed.includes(name));
  const unknown = placed.filter((name) => !units.some((unit) => nameOf(unit) === name));
  const empty = split.flatMap((shard, i) => (shard.length === 0 ? [`shard ${i + 1}`] : []));
  const wrong = Object.entries({ missing, twice, unknown, empty }).filter(([, all]) => all.length);
  if (wrong.length > 0) {
    throw new Error(
      `The shards do not cover the suite: ${wrong.map(([what, all]) => `${what}: ${all.join(", ")}`).join("; ")}.`,
    );
  }
}

/**
 * The file Playwright's `--test-list` reads: one line a spec file and project.
 * @param {Unit[]} units
 */
export function testList(units) {
  return units.map((unit) => `${nameOf(unit)}\n`).join("");
}

/**
 * What a finished shard ran against what it was given: every planned file with as many tests, and
 * nothing else but the sign-ins. Empty when they agree.
 * @param {Unit[]} planned
 * @param {Report} report the run's JSON report
 * @returns {string[]}
 */
export function differences(planned, report) {
  const ran = unitsOf(report, (test) => (test.results?.length ?? 0) > 0).filter(
    (unit) => unit.project !== SETUP_PROJECT,
  );
  /** @param {Unit[]} units */
  const byName = (units) => new Map(units.map((unit) => [nameOf(unit), unit.tests]));
  const [plan, done] = [byName(planned), byName(ran)];
  return [...new Set([...plan.keys(), ...done.keys()])]
    .filter((name) => plan.get(name) !== done.get(name))
    .map((name) => `${name}: ${plan.get(name) ?? 0} planned, ${done.get(name) ?? 0} ran`);
}

/**
 * The seconds each file of a finished run took, by project.
 * @param {Report} report
 * @returns {Map<string, Map<string, number>>}
 */
function spentIn(report) {
  /** @type {Map<string, Map<string, number>>} */
  const run = new Map();
  /** @param {Suite} suite */
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const files = run.get(test.projectName) ?? new Map();
        const results = /** @type {{ duration: number }[]} */ (test.results ?? []);
        const spent = results.reduce((sum, result) => sum + result.duration / 1000, 0);
        run.set(test.projectName, files.set(spec.file, (files.get(spec.file) ?? 0) + spent));
      }
    }
    for (const inner of suite.suites ?? []) visit(inner);
  };
  for (const suite of report.suites) visit(suite);
  return run;
}

/**
 * How a shard's planned time compares with the real one, so timings that have aged show: the whole
 * share, and the files that took at least half as long again as planned and 15 s more.
 * @param {(Unit & { seconds: number })[]} planned
 * @param {Report} report
 */
export function drift(planned, report) {
  const spent = spentIn(report);
  const files = planned.map((unit) => ({
    name: nameOf(unit),
    planned: unit.seconds,
    real: spent.get(unit.project)?.get(unit.file) ?? 0,
  }));
  /** @param {(file: { planned: number, real: number }) => number} pick */
  const sum = (pick) => files.reduce((total, file) => total + pick(file), 0);
  return {
    planned: sum((file) => file.planned),
    real: sum((file) => file.real),
    slower: files.filter(({ planned: p, real }) => real > p * 1.5 && real > p + 15),
  };
}

/**
 * How fast a run's taps were, from the annotations `phone-inp.spec` writes ("… tap → /people: More
 * 64 ms, the row 128 ms (CPU ×4)"): the first tap after a page loads (a bar tab, More) apart from the
 * one after it (a row in More), because late work lands on the first (v4.10.2's first head, 22 Dec
 * 2026: 264 ms on More while the row got faster). Empty in a shard without that spec.
 * @param {Report} report
 * @returns {string[]}
 */
export function tapLines(report) {
  /** @type {{ first: number[], next: number[] }} */
  const taps = { first: [], next: [] };
  /** @param {Suite} suite */
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        for (const result of /** @type {{ annotations?: { type: string, description?: string }[] }[]} */ (
          test.results ?? []
        )) {
          for (const { type, description = "" } of result.annotations ?? []) {
            if (type !== "phone-inp") continue;
            const [, tapped = ""] = description.split("; tap → ");
            for (const [, which, ms] of tapped.matchAll(/(the tab|More|the row) (\d+) ms/g)) {
              taps[which === "the row" ? "next" : "first"].push(Number(ms));
            }
          }
        }
      }
    }
    for (const inner of suite.suites ?? []) visit(inner);
  };
  for (const suite of report.suites) visit(suite);
  /** @param {string} name @param {number[]} times */
  const line = (name, times) => {
    const sorted = [...times].sort((a, b) => a - b);
    const over = sorted.filter((ms) => ms > MAX_TAP_MS).length;
    return `${name}: ${sorted.length} taps, middle ${sorted[Math.floor(sorted.length / 2)]} ms, slowest ${sorted.at(-1)} ms, ${over} over ${MAX_TAP_MS}.`;
  };
  return [
    ...(taps.first.length > 0 ? [line("First tap after a page loads", taps.first)] : []),
    ...(taps.next.length > 0 ? [line("The tap after it (a row in More)", taps.next)] : []),
  ];
}

/**
 * The timings of one or more finished runs: the median seconds of each file in each project.
 * @param {Report[]} reports merged JSON reports, one a run
 * @returns {Seconds}
 */
export function timingsOf(reports) {
  /** @type {Map<string, Map<string, number[]>>} */
  const all = new Map();
  for (const report of reports) {
    for (const [project, files] of spentIn(report)) {
      const known = all.get(project) ?? new Map();
      for (const [file, spent] of files) known.set(file, [...(known.get(file) ?? []), spent]);
      all.set(project, known);
    }
  }
  /** @param {number[]} values */
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length / 2;
    return ((sorted[Math.ceil(middle) - 1] ?? 0) + (sorted[Math.floor(middle)] ?? 0)) / 2;
  };
  const apart = new Set([SETUP_PROJECT, ...SERIAL_PROJECTS]);
  return Object.fromEntries(
    [...all]
      .filter(([project]) => !apart.has(project))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([project, files]) => [
        project,
        Object.fromEntries(
          [...files]
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([file, spent]) => [file, Math.round(median(spent) * 10) / 10]),
        ),
      ]),
  );
}
