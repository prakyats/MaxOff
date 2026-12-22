import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import config from "../playwright.config";
import {
  AFTER_LAST_SECONDS,
  assertWhole,
  differences,
  drift,
  MAX_TAP_MS,
  secondsOf,
  SERIAL_PROJECTS,
  SETUP_PROJECT,
  shardedUnits,
  splitUnits,
  tapLines,
  testList,
  timingsOf,
  unitsOf,
} from "../scripts/lib/ci-shards.mjs";
import type { Report, Unit } from "../scripts/lib/ci-shards.mjs";
import { jobs, runScript, script, step, workflow } from "./workflows";

/**
 * CI runs Playwright on many runners (`.github/workflows/ci.yml`). The regular shards share the
 * suite by measured time (ci-balance, owner 22 Dec 2026), the last of them then runs `owner-bulk`
 * and `push-cron` alone (owner decisions 2026-09-28 and 2026-10-09, 6b.0), and three more run the
 * working hours alone, one width each (ci-speedup, 19 Dec 2026). A project or a spec file that none of
 * them runs would never run in CI, silently; this keeps the workflow, the config, the split and
 * the suite in step.
 */
const CI = workflow("ci.yml");
const E2E = jobs(CI).e2e!;
const names = (config.projects ?? []).map((project) => project.name ?? "");
const REGULAR_SHARDS = Number(CI.match(/^ {2}REGULAR_SHARDS: (\d+)$/m)?.[1]);
const { seconds: TIMINGS } = JSON.parse(readFileSync("e2e/shard-timings.json", "utf8"));

/** The bash of the `changes` job's `e2e` step (it has an id, not a name). */
const E2E_DECISION = script(
  jobs(CI).changes!.replace("\n      - id: e2e\n", "\n      - name: e2e\n"),
  "e2e",
);

const nameOf = (unit: Unit) => `[${unit.project}] ${unit.file}`;

describe("the CI Playwright shards", () => {
  it("follow from one setting: the regular ones, then the working hours, one width each", () => {
    const shards = script(jobs(CI).changes!, "The shards");
    for (const regular of [REGULAR_SHARDS, 1, 20]) {
      const run = runScript(shards, { REGULAR_SHARDS: String(regular) });
      expect(run.code, run.text).toBe(0);
      const [matrix, total] = run.output.trim().split("\n");
      expect(total).toBe(`total=${regular + 3}`);
      const { include } = JSON.parse(matrix!.replace(/^shards=/, ""));
      expect(include.map((entry: { shard: number }) => entry.shard)).toEqual(
        Array.from({ length: regular + 3 }, (_, i) => i + 1),
      );
      expect(include.every((entry: { total: number }) => entry.total === regular + 3)).toBe(true);
      expect(include.slice(0, regular)).toEqual(
        include.slice(0, regular).map(({ shard }: { shard: number }) => ({
          shard,
          total: regular + 3,
          regular,
        })),
      );
      // The working hours' shards take no share: no `regular`, each its own width.
      expect(include.slice(regular)).toEqual(
        ["working-hours", "working-hours-375", "working-hours-430"].map((hours, i) => ({
          shard: regular + 1 + i,
          total: regular + 3,
          hours,
        })),
      );
    }
    expect(CI.match(/REGULAR_SHARDS: /g)).toHaveLength(1);
    expect(CI).toContain("shards: ${{ steps.shards.outputs.shards }}");
    expect(E2E).toContain("matrix: ${{ fromJSON(needs.changes.outputs.shards) }}");
    // No shard number written out anywhere else.
    expect(E2E).not.toMatch(/matrix\.shard (<=|==|>=|<|>) \d/);
  });

  it("are each their own runner with one worker", () => {
    expect(E2E).toContain("name: playwright (shard ${{ matrix.shard }}/${{ matrix.total }})");
    expect(E2E).toContain("fail-fast: false");
    const runs = [...E2E.matchAll(/^.*pnpm test:e2e .*$/gm)].map(([line]) => line);
    expect(runs).toHaveLength(5);
    // The serial projects set one worker themselves; owner-bulk's file is serial.
    for (const line of runs.filter((l) => !/owner-bulk|push-cron/.test(l))) {
      expect(line).toContain("--workers=1");
    }
    expect(config.workers === 1 || !process.env.CI).toBe(true);
  });

  it("start the browser, the database and the file storage together, and stop on any that fails", () => {
    const start = script(E2E, "Chromium (apt only if it cannot launch), Supabase and file storage");
    const dir = mkdtempSync(join(tmpdir(), "runner-temp-"));
    try {
      /** Runs the step with `pnpm` and `node` standing in; `fails` is the command that exits 1. */
      const run = (fails: string) =>
        runScript(
          start,
          { RUNNER_TEMP: dir },
          { node: "echo launched", pnpm: `echo "ran $*"; case "$*" in ${fails}) exit 1 ;; esac` },
        );
      const all = run("nothing");
      expect(all.code).toBe(0);
      for (const ran of ["playwright install chromium", "supabase start", "storage:start"]) {
        expect(all.text).toContain(ran);
      }
      for (const fails of ["*'install chromium'", "'supabase start'*", "storage:start"]) {
        const one = run(fails);
        expect(one.code, fails).toBe(1);
        expect(one.text.match(/::error::/g), fails).toHaveLength(1);
        // The others' logs are printed all the same.
        expect(one.text.match(/::group::/g), fails).toHaveLength(3);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("share the suite on the regular ones, exactly as the split says, and check that it ran", () => {
    const plan = step(E2E, "This shard's share of the suite, by measured time");
    const run = step(E2E, "Playwright, this shard's share");
    const ran = step(E2E, "Every test of this shard's share ran");
    for (const text of [plan, run, ran]) expect(text).toContain("if: matrix.regular\n");
    expect(plan).toContain(
      'ci-shards.mjs plan --shard ${{ matrix.shard }} --of ${{ matrix.regular }} --dir "$RUNNER_TEMP/shard"',
    );
    expect(run).toContain('--test-list="$RUNNER_TEMP/shard/tests.txt"');
    // Nothing else may narrow what the list names.
    expect(run).not.toMatch(/--(project|shard|grep|no-deps|last-failed|only-changed|pass-with)/);
    expect(run).toContain("PLAYWRIGHT_JSON_OUTPUT_FILE: ${{ runner.temp }}/shard/report.json");
    expect(ran).toContain('--dir "$RUNNER_TEMP/shard" --report "$RUNNER_TEMP/shard/report.json"');
    expect(E2E.indexOf(plan)).toBeLessThan(E2E.indexOf(run));
    expect(E2E.indexOf(run)).toBeLessThan(E2E.indexOf(ran));
  });

  it("run every serial project alone, in a step of its own", () => {
    for (const name of SERIAL_PROJECTS) expect(names).toContain(name);
    // A project that asks for one worker, or runs after one that does, is serial: it must be
    // declared, or the split would put it on a shard beside others.
    const serial = (config.projects ?? []).filter(
      ({ name, workers, dependencies = [] }) =>
        name !== SETUP_PROJECT &&
        (workers === 1 || dependencies.some((project) => SERIAL_PROJECTS.includes(project))),
    );
    for (const { name } of serial) expect(SERIAL_PROJECTS).toContain(name);
    const mapped = script(jobs(CI).changes!, "The shards").match(/working-hours[-\d]*(?=")/g) ?? [];
    const alone = [...E2E.matchAll(/--project=([\w-]+) --no-deps/g)].map(([, name]) => name);
    expect([...alone, ...mapped]).toEqual(SERIAL_PROJECTS);
  });

  it("run owner-bulk alone after the rest of the last regular shard, then push-cron after it", () => {
    const share = E2E.indexOf("--test-list=");
    const bulk = "--project=owner-bulk --no-deps";
    const cron = "--project=push-cron --no-deps";
    const steps = E2E.split("\n      - ");
    for (const project of [bulk, cron]) {
      expect(steps.find((text) => text.includes(project))).toContain(
        "if: matrix.shard == matrix.regular\n",
      );
    }
    expect(E2E.indexOf(bulk)).toBeGreaterThan(share);
    expect(E2E.indexOf(cron)).toBeGreaterThan(E2E.indexOf(bulk));
  });

  it("run the working hours alone on their own shards, one width each, one worker (v1.9 W4)", () => {
    // Each width on its own runner and database, after the sign-ins and nothing else.
    const setup = "--project=setup --workers=1";
    const hours = "--project=${{ matrix.hours }} --no-deps --workers=1";
    const steps = E2E.split("\n      - ");
    for (const project of [setup, hours]) {
      expect(steps.find((text) => text.includes(project))).toContain("if: matrix.hours");
    }
    expect(E2E.indexOf(hours)).toBeGreaterThan(E2E.indexOf(setup));
    // Never on a shard that also runs the rest of the suite.
    expect(E2E).not.toMatch(/--project=working-hours/);
  });

  it("each leave their report in blob-report/, under a name of its own, passed or not", () => {
    // A report moved there after the command was lost whenever the command failed, the one time it
    // is needed; and the reports of every shard are merged from one folder.
    const files = E2E.split("\n      - ")
      .filter((text) => text.includes("pnpm test:e2e "))
      .map((text) => text.match(/PLAYWRIGHT_BLOB_OUTPUT_FILE: (blob-report\/\S.*\.zip)$/m)?.[1]);
    expect(files).toEqual([
      "blob-report/report-shard-${{ matrix.shard }}.zip",
      "blob-report/report-owner-bulk.zip",
      "blob-report/report-push-cron.zip",
      "blob-report/report-setup-${{ matrix.shard }}.zip",
      "blob-report/report-${{ matrix.hours }}.zip",
    ]);
    expect(E2E).toMatch(/if: \$\{\{ !cancelled\(\) \}\}\n {8}uses: actions\/upload-artifact@v4/);
  });

  it("are skipped on main only by a check of every one of them, by the same count", () => {
    // The `changes` job's e2e decision reads each `playwright (shard N/<total>)` check run: its
    // total must be the matrix's, or a shard would go unchecked (owner 3 Dec 2026).
    expect(CI).toContain("SHARDS: ${{ steps.shards.outputs.total }}");
    expect(CI).toContain('name="playwright (shard $n/$SHARDS)"');
    expect(CI).toContain("needs.changes.outputs.e2e == 'true'");
  });

  it("run on main when their number is not known, rather than skip on a check of none", () => {
    const decide = E2E_DECISION;
    for (const total of ["", "0", "x"]) {
      const run = runScript(decide, {
        SHARDS: total,
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/main",
      });
      expect(run, total).toMatchObject({ code: 0, output: "e2e=true\n" });
      expect(run.text).toContain("the number of shards is not known");
    }
    // A failing `jq` fails the step that counts them, too.
    const count = script(jobs(CI).changes!, "The shards");
    expect(runScript(count, { REGULAR_SHARDS: "12" }, { jq: "exit 1" }).code).not.toBe(0);
    const later = 'case "$*" in *length*) exit 1 ;; *) echo "{}" ;; esac';
    expect(runScript(count, { REGULAR_SHARDS: "12" }, { jq: later }).code).not.toBe(0);
  });

  it("are skipped on main only by this workflow's own shard check runs (#201 review)", () => {
    // A same-named check from another workflow or app must never count: the lookup reads the CI
    // workflow's runs on the pull request's head and keeps only their check suites' runs from the
    // github-actions app.
    expect(CI).toContain('"repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs"');
    expect(CI).toContain('-f head_sha="$pr_head"');
    expect(CI).toContain(
      'select(.app.slug == "github-actions" and (.check_suite.id as $id | $suites | index($id) != null))',
    );
    expect(CI).toMatch(/\$suites"' as \$suites \| \[\.check_runs\[\] \| select/);
  });
});

describe("the required `playwright` check", () => {
  const job = jobs(CI).playwright!;
  const gate = script(job, "Every shard passed");
  /** What a full run looks like to the gate; each case changes what differs. */
  const full = { CHANGES: "success", CODE: "true", E2E: "true", FULL: "true", SHARDS: "success" };
  const code = (env: Partial<typeof full>) => runScript(gate, { ...full, ...env }).code;

  it("keeps its name, waits for every shard and always answers", () => {
    expect(CI).toMatch(/^ {4}name: playwright$/m);
    expect(CI).toMatch(/^ {4}name: pgTAP$/m);
    expect(CI).toMatch(/^ {4}name: typecheck · lint · format · unit · build$/m);
    expect(job).toContain("needs: [changes, e2e]\n    if: always()\n");
    expect(job).toContain("SHARDS: ${{ needs.e2e.result }}");
  });

  it("answers as soon as the shards are done: the report is another job's", () => {
    expect(job).not.toContain("uses:");
    expect(job).not.toContain("merge-reports");
    const report = jobs(CI)["playwright-report"]!;
    expect(report).toContain("name: playwright report\n    needs: e2e\n");
    expect(report).toContain("merge-reports --reporter html ./all-blob-reports");
    // A download that fails there never keeps a tested commit from staging.
    expect(report).toContain("continue-on-error: true");
  });

  it("passes when every shard passed", () => {
    expect(code({})).toBe(0);
  });

  it("fails when a shard failed or was cancelled, or nothing decided what to run", () => {
    expect(code({ SHARDS: "failure" })).toBe(1);
    expect(code({ SHARDS: "cancelled" })).toBe(1);
    expect(code({ CHANGES: "failure", CODE: "", E2E: "", SHARDS: "skipped" })).toBe(1);
    expect(code({ CHANGES: "cancelled", CODE: "", E2E: "", SHARDS: "skipped" })).toBe(1);
  });

  it("fails when the shards never ran and no rule skips them", () => {
    expect(code({ SHARDS: "skipped" })).toBe(1);
    expect(code({ SHARDS: "skipped", E2E: "" })).toBe(1);
    expect(code({ SHARDS: "" })).toBe(1);
  });

  it("passes on shards a rule skipped: docs only, a merge already tested, a dispatch without them", () => {
    expect(code({ SHARDS: "skipped", CODE: "false", E2E: "" })).toBe(0);
    expect(code({ SHARDS: "skipped", E2E: "false" })).toBe(0);
    expect(code({ SHARDS: "skipped", FULL: "false" })).toBe(0);
  });
});

describe("the split of the real suite", () => {
  /** Playwright's own list of the suite, as each shard reads it. */
  const list = (args: string[] = []): Report =>
    JSON.parse(
      execFileSync("pnpm", ["exec", "playwright", "test", ...args, "--list", "--reporter=json"], {
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
      }),
    );
  let suite: Report;
  beforeAll(() => {
    suite = list();
  }, 120_000);

  it("runs every test in exactly one place: one regular shard, a serial step or the sign-ins", () => {
    const split = splitUnits(shardedUnits(suite), TIMINGS, REGULAR_SHARDS);
    expect(split).toHaveLength(REGULAR_SHARDS);
    const apart = unitsOf(suite).filter((unit) =>
      [SETUP_PROJECT, ...SERIAL_PROJECTS].includes(unit.project),
    );
    const placed = [...split.flatMap((shard) => shard.units), ...apart].map(nameOf);
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed.sort()).toEqual(unitsOf(suite).map(nameOf).sort());
    // By test, not only by file: nothing is lost in the counting.
    let tests = 0;
    const count = (suites: Report["suites"]): void =>
      suites.forEach((inner) => {
        for (const spec of inner.specs ?? []) tests += spec.tests.length;
        count(inner.suites ?? []);
      });
    count(suite.suites);
    const units = [...split.flatMap((shard) => shard.units), ...apart];
    expect(units.reduce((sum, unit) => sum + unit.tests, 0)).toBe(tests);
  });

  it("is a list Playwright reads as meant: the twelve lists together select the same tests", () => {
    const dir = mkdtempSync(join(tmpdir(), "shard-lists-"));
    try {
      const units = shardedUnits(suite);
      const lists = splitUnits(units, TIMINGS, REGULAR_SHARDS).map((shard) =>
        testList(shard.units),
      );
      writeFileSync(join(dir, "tests.txt"), lists.join(""));
      const selected = unitsOf(list([`--test-list=${join(dir, "tests.txt")}`]));
      expect(selected.filter((unit) => unit.project !== SETUP_PROJECT)).toEqual(units);
      // The sign-ins come along whole, as the dependency they are.
      expect(selected.filter((unit) => unit.project === SETUP_PROJECT)).toEqual(
        unitsOf(suite).filter((unit) => unit.project === SETUP_PROJECT),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("keeps the suite's order, so a shard is one unbroken stretch of it", () => {
    const units = shardedUnits(suite);
    const split = splitUnits(units, TIMINGS, REGULAR_SHARDS);
    expect(split.flatMap((shard) => shard.units)).toEqual(units);
  });

  it("gives a new spec file and a new project a shard before anyone has timed them", () => {
    const added: Unit[] = [
      { project: "desktop", file: "a-new-one.spec.ts", tests: 3 },
      { project: "mobile", file: "new-flow.spec.ts", tests: 40 },
      { project: "a-new-project", file: "zz-last.spec.ts", tests: 1 },
    ];
    const order = [...names, "a-new-project"];
    const units = [...shardedUnits(suite), ...added].sort(
      (a, b) =>
        order.indexOf(a.project) - order.indexOf(b.project) ||
        (a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
    );
    const placed = splitUnits(units, TIMINGS, REGULAR_SHARDS).flatMap((shard) => shard.units);
    expect(placed).toEqual(units);
    // Even with no timings at all.
    expect(splitUnits(units, {}, REGULAR_SHARDS).flatMap((shard) => shard.units)).toEqual(units);
  });

  it("splits as well for another number of shards, should the account allow more", () => {
    const units = shardedUnits(suite);
    const seconds = secondsOf(units, TIMINGS);
    const total = seconds.reduce((sum, each) => sum + each, AFTER_LAST_SECONDS);
    for (const shards of [8, REGULAR_SHARDS, 16, 20, 28]) {
      const split = splitUnits(units, TIMINGS, shards);
      expect(split).toHaveLength(shards);
      expect(split.flatMap((shard) => shard.units)).toEqual(units);
      // Never more than one file over an even share.
      const most = Math.max(...split.map((shard) => shard.seconds));
      expect(most).toBeLessThan(total / shards + Math.max(...seconds));
    }
  });

  it("never runs dashboards before mobile or launch on one database (docs/IDEAS.md)", () => {
    for (const { units } of splitUnits(shardedUnits(suite), TIMINGS, REGULAR_SHARDS)) {
      const files = units.map((unit) => unit.file);
      const after = files.slice(files.indexOf("dashboards.spec.ts") + 1);
      if (!files.includes("dashboards.spec.ts")) continue;
      expect(after).not.toContain("mobile.spec.ts");
      expect(after).not.toContain("launch.spec.ts");
    }
  });
});

describe("splitUnits", () => {
  const unit = (file: string, tests = 1, project = "desktop"): Unit => ({ project, file, tests });
  const files = (split: { units: Unit[] }[]) =>
    split.map((shard) => shard.units.map((u) => u.file).join(" "));

  it("evens out the time, not the number of tests, the last shard's own steps counted in", () => {
    const units = ["a", "b", "c", "d", "e", "f"].map((file) => unit(file));
    const timings = { desktop: { a: 100, b: 10, c: 10, d: 80, e: 60, f: 20 } };
    const split = splitUnits(units, timings, 3);
    expect(files(split)).toEqual(["a", "b c d", "e f"]);
    expect(split.map((shard) => shard.seconds)).toEqual([100, 100, 80 + AFTER_LAST_SECONDS]);
  });

  it("estimates an untimed file from its tests, at the average of the timed ones", () => {
    const units = [unit("a", 10), unit("b", 30), unit("new", 5)];
    expect(secondsOf(units, { desktop: { a: 20, b: 60 } })).toEqual([20, 60, 10]);
    expect(secondsOf(units, {})).toEqual([10, 30, 5]);
  });

  it("keeps a pair that must not meet apart even when an even split would join them", () => {
    const units = ["a", "dashboards.spec.ts", "launch.spec.ts", "z"].map((file) => unit(file));
    const timings = {
      desktop: { a: 90, "dashboards.spec.ts": 10, "launch.spec.ts": 60, z: 9 },
    };
    expect(files(splitUnits(units, timings, 2))).toEqual([
      "a dashboards.spec.ts",
      "launch.spec.ts z",
    ]);
    const even = { desktop: { a: 100, "dashboards.spec.ts": 10, "launch.spec.ts": 10, z: 59 } };
    expect(files(splitUnits(units, even, 2))).toEqual(["a dashboards.spec.ts", "launch.spec.ts z"]);
    // The other way round they may share a shard: the leftovers come after.
    const back = ["launch.spec.ts", "z"].map((file) => unit(file));
    const both = [...back, unit("dashboards.spec.ts", 1, "mobile"), unit("big", 1, "mobile")];
    const heavy = {
      desktop: { "launch.spec.ts": 1, z: 1 },
      mobile: { "dashboards.spec.ts": 1, big: 500 },
    };
    expect(files(splitUnits(both, heavy, 2))).toEqual([
      "launch.spec.ts z dashboards.spec.ts",
      "big",
    ]);
  });

  it("refuses what it cannot split, and a split that loses, repeats or invents a file", () => {
    const [a, b, c] = [unit("a"), unit("b"), unit("c")] as const;
    expect(() => splitUnits([a, b], {}, 3)).toThrow("cannot be split into 3 shards");
    expect(() => assertWhole([a, b], [[a], [b]])).not.toThrow();
    expect(() => assertWhole([a, b], [[a], []])).toThrow(
      /missing: \[desktop\] › b.*empty: shard 2/,
    );
    expect(() => assertWhole([a, b], [[a], [b, a]])).toThrow("twice: [desktop] › a");
    expect(() => assertWhole([a, b], [[a], [b, c]])).toThrow("unknown: [desktop] › c");
  });
});

describe("what a shard ran", () => {
  const report = (ran: Record<string, number[]>): Report => ({
    config: { projects: [{ name: "setup" }, { name: "desktop" }] },
    suites: Object.entries(ran).map(([key, results]) => {
      const [projectName, file] = key.split(" ") as [string, string];
      return {
        file,
        specs: results.map((duration) => ({
          file,
          tests: [{ projectName, results: duration < 0 ? [] : [{ duration }] }],
        })),
      };
    }),
  });
  const planned = [
    { project: "desktop", file: "a", tests: 2 },
    { project: "desktop", file: "b", tests: 1 },
  ];

  it("agrees when every planned test has a result; the sign-ins are extra", () => {
    const ran = report({ "setup auth": [1], "desktop a": [1, 0], "desktop b": [5] });
    expect(differences(planned, ran)).toEqual([]);
  });

  it("names a file that did not run, ran in part, or was never planned", () => {
    const ran = report({ "desktop a": [1, -1], "desktop c": [5] });
    expect(differences(planned, ran)).toEqual([
      "[desktop] › a: 2 planned, 1 ran",
      "[desktop] › b: 1 planned, 0 ran",
      "[desktop] › c: 0 planned, 1 ran",
    ]);
  });

  it("shows the planned time beside the real one, and the files whose timing has aged", () => {
    const timed = [
      { ...planned[0]!, seconds: 20 },
      { ...planned[1]!, seconds: 10 },
    ];
    const ran = report({ "setup auth": [9000], "desktop a": [30000, 8000], "desktop b": [14000] });
    expect(drift(timed, ran)).toEqual({
      planned: 30,
      real: 52,
      slower: [{ name: "[desktop] › a", planned: 20, real: 38 }],
    });
  });

  it("tells the first tap after a page loads from the one after it", () => {
    const tapped = (...descriptions: string[]): Report => ({
      ...report({}),
      suites: [
        {
          specs: [
            {
              file: "phone-inp.spec.ts",
              tests: descriptions.map((description) => ({
                projectName: "mobile",
                results: [{ duration: 1, annotations: [{ type: "phone-inp", description }] }],
              })),
            },
          ],
        },
      ],
    });
    const long = "long tasks 5 (longest 149 ms, blocking 197 ms)";
    const ran = tapped(
      `/today: ${long}; tap → /approvals: the tab 96 ms (CPU ×4)`,
      `/tasks: ${long}; tap → /clients: More 264 ms, the row 80 ms (CPU ×4)`,
      `/clients: ${long}; tap → /people: More 200 ms, the row 88 ms (CPU ×4)`,
    );
    expect(tapLines(ran)).toEqual([
      "First tap after a page loads: 3 taps, middle 200 ms, slowest 264 ms, 1 over 200.",
      "The tap after it (a row in More): 2 taps, middle 88 ms, slowest 88 ms, 0 over 200.",
    ]);
    expect(tapLines(report({ "desktop a": [1000] }))).toEqual([]);
    // The spec's own limit and words.
    const spec = readFileSync("e2e/phone-inp.spec.ts", "utf8");
    expect(spec).toContain(`const MAX_INP_MS = ${MAX_TAP_MS};`);
    expect(spec).toContain("; tap → ${next}: ${taps.map((tap) => `${tap.name} ${tap.inp} ms`)");
  });

  it("times each file by its median run, without the sign-ins", () => {
    const runs = [
      report({ "setup auth": [900], "desktop a": [1000, 2000], "desktop b": [500] }),
      report({ "desktop a": [2000, 3040], "desktop b": [700] }),
      report({ "desktop a": [9000, 9000] }),
    ];
    expect(timingsOf(runs)).toEqual({ desktop: { a: 5, b: 0.6 } });
  });
});

describe("the speed A/B's declared reads", () => {
  it("come from the PR description read at run time, as data, so a re-run sees a later edit", () => {
    // #204, run 47125905871 attempt 2: a block added after the push was never seen, because the
    // body came from the event payload of the push.
    const job = jobs(CI)["speed-ab"]!;
    expect(job).toContain(
      'gh api "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER" --jq \'.body // ""\'',
    );
    expect(job).toContain("pull-requests: read");
    expect(job).toContain('--declared "$RUNNER_TEMP/ab/pr-body.md"');
    // The payload's body is only the fallback, through the environment, never in the script.
    const mentions = job
      .split("\n")
      .filter((line) => line.includes("github.event.pull_request.body"));
    expect(mentions.length).toBeGreaterThan(0);
    for (const line of mentions) {
      expect(line.trim()).toMatch(
        /^PR_BODY_AT_PUSH: \$\{\{ github\.event\.pull_request\.body \}\}$/,
      );
    }
    expect(job).not.toContain("eval ");
  });
});
