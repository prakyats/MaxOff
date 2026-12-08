// The CI speed A/B's rules (`speed-ab` in .github/workflows/ci.yml, owner-approved 3 Dec 2026),
// kept apart from `scripts/speed-ab.mjs` so they are unit-tested (`tests/speed-ab.test.ts`)
// without a network. Pure: no I/O, no clock.
//
// The A/B: the pull request's head and its merge base with `main`, each a production build behind
// its own +150 ms logging proxy to the same local Supabase (`scripts/ab-proxy.mjs`), probed side by
// side by `scripts/perf-probe.mjs --pair` as one role. It judges what CLAUDE.md's speed gate judges
// against the live release, here against the merge base:
//   * the **last byte** (the finished page), **fresh and kept-alive**: a route fails when its p50 is
//     slower than the base's by more than 100 ms, or by more than 10 % and at least 50 ms
//     (`slowerThanStaging`, the probe's own rule); more than 10 % under 50 ms only warns;
//   * a route the head answers with another status, or not as the page (the error screen, a failed
//     part, no landmark), while the base answered it as it should, fails;
//   * a route slower **only in two consecutive runs** counts (`twoRunAb`): the first run's failing
//     routes are probed once more, and only a route failing in both fails the job;
//   * the **reads**: every request each build sent to Supabase, by method and path (the proxies'
//     logs); any difference fails, with a table of what changed (CLAUDE.md: no new read added to a
//     shared layout; the advisor decides whether a change a release meant is fine).
// The warm TTFB cap (600 ms) is not judged here: with 150 ms on every database call a waterfall's
// first byte says how far the runner is from the database, not what the change did; the paired
// last byte does. Routes in NOT_GATED (the static file, the bare 404, the warm-up ping) are shown
// and judged on their status only, as in the probe.

import { median, NOT_GATED, slowerThanStaging } from "./perf-gate.mjs";

/** @typedef {"fresh" | "reused"} Kind */
/** @typedef {{ route: string, kind: Kind, status: number, total: number }} Sample */
/**
 * @typedef {{
 *   name: string,
 *   skip?: string,
 *   statusOk?: boolean,
 *   statuses?: string,
 *   contentOk?: boolean,
 *   content?: string,
 * }} RouteSummary
 */
/** @typedef {{ summary: readonly RouteSummary[], results: readonly Sample[] }} ProbeRun */
/**
 * @typedef {{
 *   head: number,
 *   base: number,
 *   delta: number,
 *   slower: "ok" | "warn" | "fail",
 * }} KindTiming
 */
/**
 * @typedef {{
 *   name: string,
 *   verdict: "PASS" | "WARN" | "FAIL" | "SKIP" | "INFO",
 *   reasons: string[],
 *   fresh?: KindTiming,
 *   warm?: KindTiming,
 *   skip?: string,
 * }} AbJudgement
 */

/** Both kinds of connection the probe makes, in the order the tables print them. */
export const KINDS = /** @type {const} */ (["fresh", "reused"]);
const KIND_NAMES = { fresh: "fresh", reused: "kept-alive" };

/**
 * The last byte's p50 of one route on one kind of connection.
 * @param {readonly Sample[]} results
 * @param {string} route
 * @param {Kind} kind
 * @returns {number | undefined} undefined when the run has no sample of it
 */
export function lastByteP50(results, route, kind) {
  const totals = results.filter((r) => r.route === route && r.kind === kind).map((r) => r.total);
  return totals.length === 0 ? undefined : median(totals);
}

/** @param {RouteSummary | undefined} row */
const answered = (row) => row !== undefined && row.statusOk !== false && row.contentOk !== false;

/** @param {RouteSummary} row */
const brokenBy = (row) =>
  [
    row.statusOk === false ? `status ${row.statuses ?? "?"}` : null,
    row.contentOk === false ? `page: ${row.content ?? "not the page"}` : null,
  ].filter((r) => r !== null);

/**
 * One route's A/B verdict: the head's run against the base's run, both from the same paired probe.
 * @param {string} name
 * @param {ProbeRun} head
 * @param {ProbeRun} base
 * @returns {AbJudgement}
 */
export function judgeAbRoute(name, head, base) {
  const headRow = head.summary.find((r) => r.name === name);
  const baseRow = base.summary.find((r) => r.name === name);
  if (headRow === undefined || headRow.skip !== undefined) {
    return { name, verdict: "SKIP", reasons: [], skip: headRow?.skip ?? "not probed" };
  }
  /** @type {string[]} */
  const reasons = [];
  /** @type {string[]} */
  const warnings = [];
  if (!answered(headRow)) {
    // Broken on the head only is the change's; broken on both is shown, not blamed on it.
    (answered(baseRow) ? reasons : warnings).push(
      ...brokenBy(headRow).map((r) => (answered(baseRow) ? r : `${r} (the base too)`)),
    );
  }
  /** @type {Partial<Record<Kind, KindTiming>>} */
  const timings = {};
  if (answered(headRow) && answered(baseRow)) {
    for (const kind of KINDS) {
      const h = lastByteP50(head.results, name, kind);
      const b = lastByteP50(base.results, name, kind);
      if (h === undefined || b === undefined) continue;
      const slower = slowerThanStaging(h, b);
      timings[kind] = { head: h, base: b, delta: h - b, slower };
      if (slower !== "ok") {
        const pct = b > 0 ? Math.round(((h - b) / b) * 100) : Infinity;
        (slower === "fail" ? reasons : warnings).push(
          `${KIND_NAMES[kind]} last byte +${Math.round(h - b)} ms (+${pct} %)`,
        );
      }
    }
  }
  if (NOT_GATED.has(name)) {
    // Only the status counts: a timing reason is shown, never judged.
    const status = reasons.filter((r) => r.startsWith("status ") || r.startsWith("page: "));
    const timing = reasons.filter((r) => !status.includes(r));
    return {
      name,
      verdict: status.length > 0 ? "FAIL" : "INFO",
      reasons: [...status, ...timing, ...warnings],
      ...timingFields(timings),
    };
  }
  const verdict = reasons.length > 0 ? "FAIL" : warnings.length > 0 ? "WARN" : "PASS";
  return {
    name,
    verdict,
    reasons: verdict === "WARN" ? warnings : reasons,
    ...timingFields(timings),
  };
}

/** @param {Partial<Record<Kind, KindTiming>>} timings */
function timingFields(timings) {
  return {
    ...(timings.fresh ? { fresh: timings.fresh } : {}),
    ...(timings.reused ? { warm: timings.reused } : {}),
  };
}

/**
 * Every route of the head's run, in its table's order.
 * @param {ProbeRun} head
 * @param {ProbeRun} base
 * @returns {AbJudgement[]}
 */
export function judgeAb(head, base) {
  return head.summary.map((row) => judgeAbRoute(row.name, head, base));
}

/**
 * The routes the first run found failing: the ones to probe once more (`perf-probe --only`).
 * @param {readonly AbJudgement[]} judgements
 * @returns {string[]}
 */
export function routesToReprobe(judgements) {
  return judgements.filter((j) => j.verdict === "FAIL").map((j) => j.name);
}

/**
 * The two-run rule (CLAUDE.md, owner 2026-10-29): a route fails only when it failed in the first
 * run **and** in the re-probe. A route the first run failed and the re-probe passed is shown as
 * PASS with both runs' reasons kept for the table (`firstRun`). A route the re-probe never got
 * (no second run) keeps the first run's verdict, so a missing re-probe never hides a failure.
 * @param {readonly AbJudgement[]} first
 * @param {readonly AbJudgement[] | null} second the re-probe's judgements (its routes only)
 * @returns {(AbJudgement & { firstRun?: AbJudgement })[]}
 */
export function twoRunAb(first, second) {
  const again = new Map((second ?? []).map((j) => [j.name, j]));
  return first.map((j) => {
    if (j.verdict !== "FAIL") return j;
    const retry = again.get(j.name);
    // Not re-probed, or skipped this time: the first run's failure stands.
    if (retry === undefined || retry.verdict === "SKIP") return j;
    return { ...retry, firstRun: j };
  });
}

/**
 * A proxy log (`scripts/ab-proxy.mjs`: one `METHOD /path?query` line per request) as counts by
 * method and path. The query is left out: it carries the ids and dates of the moment, the path
 * names the table or function read.
 * @param {string} text
 * @returns {Map<string, number>}
 */
export function parseReadLog(text) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    const [method = "", target = ""] = trimmed.split(" ");
    const key = `${method} ${target.split("?")[0]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * The reads that differ between the two builds, by method and path, sorted by path.
 * @param {Map<string, number>} head
 * @param {Map<string, number>} base
 * @returns {{ headTotal: number, baseTotal: number, same: boolean, rows: { key: string, head: number, base: number }[] }}
 */
export function diffReads(head, base) {
  const keys = [...new Set([...head.keys(), ...base.keys()])].sort();
  const rows = keys
    .map((key) => ({ key, head: head.get(key) ?? 0, base: base.get(key) ?? 0 }))
    .filter((row) => row.head !== row.base);
  const sum = (/** @type {Map<string, number>} */ m) => [...m.values()].reduce((a, b) => a + b, 0);
  return { headTotal: sum(head), baseTotal: sum(base), same: rows.length === 0, rows };
}

/**
 * The reads a pull request declares it changes (owner, 3 Dec 2026: a release that means to add
 * or swap a read says so), from its description's fenced block:
 *
 *     ```speed-ab-reads
 *     + POST /rest/v1/rpc/today_summary
 *     - GET /rest/v1/tasks
 *     + [owner] /rest/v1/rpc/revenue_month
 *     ```
 *
 * `+` the head reads it more (or newly), `-` less (or no more); the method is optional, and a
 * `[role]` limits the line to that role's run. The info string may end with a colon.
 * @param {string} body
 * @returns {{ sign: "+" | "-", role: string | null, method: string | null, path: string, line: string }[]}
 */
export function parseDeclaredReads(body) {
  /** @type {{ sign: "+" | "-", role: string | null, method: string | null, path: string, line: string }[]} */
  const declared = [];
  const fence = /^\s*(```|~~~)\s*speed-ab-reads:?\s*$([\s\S]*?)^\s*\1\s*$/gm;
  for (const block of body.replace(/\r\n/g, "\n").matchAll(fence)) {
    for (const raw of (block[2] ?? "").split("\n")) {
      const line = raw.trim();
      if (line === "" || line.startsWith("#")) continue;
      const match = /^([+-])\s*(?:\[(\w+)\]\s*)?(?:([A-Z]+)\s+)?(\/\S*)$/.exec(line);
      if (!match)
        throw new Error(`speed-ab-reads: cannot read "${line}" (+|- [role] [METHOD] /path)`);
      declared.push({
        sign: /** @type {"+" | "-"} */ (match[1]),
        role: match[2] ?? null,
        method: match[3] ?? null,
        path: (match[4] ?? "").split("?")[0] ?? "",
        line,
      });
    }
  }
  return declared;
}

/**
 * The reads' difference against the declared one, for one role: a differing read nobody declared
 * (or declared the other way) fails; a declared line this role's run never shows is reported, not
 * failed (a release's reads usually differ by role: an Owner-only read is absent from Crew's run).
 * @param {ReturnType<typeof diffReads>} reads
 * @param {ReturnType<typeof parseDeclaredReads>} declared
 * @param {string} role
 */
export function checkDeclaredReads(reads, declared, role) {
  const mine = declared.filter((d) => d.role === null || d.role === role);
  const covers = (
    /** @type {(typeof mine)[number]} */ d,
    /** @type {{ key: string, head: number, base: number }} */ row,
  ) => {
    const [method = "", path = ""] = row.key.split(" ");
    return (
      (d.method === null || d.method === method) &&
      d.path === path &&
      (d.sign === "+" ? row.head > row.base : row.head < row.base)
    );
  };
  const undeclared = reads.rows.filter((row) => !mine.some((d) => covers(d, row)));
  const unseen = mine.filter((d) => !reads.rows.some((row) => covers(d, row)));
  return { declared: mine, undeclared, unseen, ok: undeclared.length === 0 };
}

const ms = (/** @type {number} */ v) => `${Math.round(v)}`;
const signed = (/** @type {number} */ v) => `${v >= 0 ? "+" : ""}${Math.round(v)}`;

/**
 * The job summary: the verdict line, the per-route table (fresh and kept-alive last byte p50,
 * base, head, Δ) and the reads.
 * @param {{
 *   role: string,
 *   judgements: readonly (AbJudgement & { firstRun?: AbJudgement })[],
 *   reprobed: readonly string[],
 *   reads: ReturnType<typeof diffReads>,
 *   samples: number,
 *   declared?: ReturnType<typeof parseDeclaredReads>,
 * }} input
 * @returns {{ markdown: string, pass: boolean }}
 */
export function abReport({ role, judgements, reprobed, reads, samples, declared = [] }) {
  const failing = judgements.filter((j) => j.verdict === "FAIL");
  const check = checkDeclaredReads(reads, declared, role);
  const pass = failing.length === 0 && check.ok;
  const lines = [`### Speed A/B: ${role}, head vs merge base`, ""];
  lines.push(
    pass
      ? `**PASS**: no route's finished page slower than the base (fresh or kept-alive), ${
          reads.same
            ? `reads identical (${reads.headTotal} each)`
            : `reads differ only as declared (head ${reads.headTotal}, base ${reads.baseTotal})`
        }.`
      : `**FAIL**: ${[
          failing.length > 0
            ? `${failing.length} route(s) slower or broken in two consecutive runs: ${failing
                .map((j) => `${j.name} (${j.reasons.join("; ")})`)
                .join(", ")}`
            : null,
          check.ok
            ? null
            : `${check.undeclared.length} read(s) differ undeclared (head ${reads.headTotal}, base ${reads.baseTotal}; table below)`,
        ]
          .filter(Boolean)
          .join("; ")}.`,
  );
  lines.push("");
  lines.push(
    `Rule (CLAUDE.md speed gate): the last byte p50, fresh and kept-alive, not slower than the base by > 100 ms, or by > 10 % and ≥ 50 ms; a route counts only when slow in two consecutive runs. ${samples} samples per cell, +150 ms per database call. ${
      reprobed.length > 0 ? `Re-probed: ${reprobed.join(", ")}.` : "Nothing needed a re-probe."
    }`,
  );
  lines.push("");
  lines.push(
    "| Route | Fresh base | Fresh head | Δ | Kept-alive base | Kept-alive head | Δ | Verdict |",
  );
  lines.push("|---|---|---|---|---|---|---|---|");
  const cells = (/** @type {KindTiming | undefined} */ t) =>
    t ? [ms(t.base), ms(t.head), signed(t.delta)] : ["·", "·", "·"];
  for (const j of judgements) {
    if (j.verdict === "SKIP") {
      lines.push(`| ${j.name} | · | · | · | · | · | · | SKIP: ${j.skip ?? ""} |`);
      continue;
    }
    const why = j.reasons.length > 0 ? `: ${j.reasons.join("; ")}` : "";
    const first = j.firstRun ? ` (first run: ${j.firstRun.reasons.join("; ")})` : "";
    const verdict = j.verdict === "FAIL" ? `**FAIL**${why}` : `${j.verdict}${why}${first}`;
    lines.push(`| ${j.name} | ${[...cells(j.fresh), ...cells(j.warm)].join(" | ")} | ${verdict} |`);
  }
  lines.push("");
  if (reads.same) {
    lines.push(`**Reads identical**: ${reads.headTotal} each, the same by method and path.`);
  } else {
    lines.push(
      `**Reads differ**: head ${reads.headTotal}, base ${reads.baseTotal}. By method and path:`,
    );
    lines.push("", "| Read | Base | Head | Δ | Declared |", "|---|---|---|---|---|");
    for (const row of reads.rows) {
      const undeclared = check.undeclared.includes(row);
      lines.push(
        `| \`${row.key}\` | ${row.base} | ${row.head} | ${signed(row.head - row.base)} | ${undeclared ? "**no**" : "yes"} |`,
      );
    }
  }
  lines.push("");
  if (check.declared.length === 0) {
    lines.push("Declared read changes (`speed-ab-reads` in the PR description): none.");
  } else {
    lines.push("Declared read changes (`speed-ab-reads` in the PR description):", "");
    for (const d of check.declared) {
      lines.push(
        `- \`${d.line}\`${check.unseen.includes(d) ? " (not seen in this role's run)" : ""}`,
      );
    }
  }
  lines.push("");
  return { markdown: lines.join("\n"), pass };
}

/** The latency the CI A/B adds to every database call, in ms (the same-machine A/B's 150 ms). */
export const AB_PROXY_DELAY_MS = 150;

/**
 * `scripts/ab-proxy.mjs`'s options: each from its flag, else its environment variable, else the
 * default. `--port`/`AB_PROXY_PORT` and `--upstream`/`AB_PROXY_UPSTREAM` are required;
 * `--delay`/`AB_PROXY_DELAY_MS` defaults to AB_PROXY_DELAY_MS; `--log`/`AB_PROXY_LOG` (one
 * `METHOD /path?query` line per request forwarded) is optional.
 * @param {readonly string[]} argv the arguments after the script's name
 * @param {Record<string, string | undefined>} env
 * @returns {{ port: number, upstream: URL, delayMs: number, log: string | null }}
 */
export function abProxyOptions(argv, env) {
  /** @type {Record<string, string>} */
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i] ?? "";
    const value = argv[i + 1];
    if (!key.startsWith("--") || value === undefined) {
      throw new Error(`ab-proxy: expected --flag value pairs, got ${key}`);
    }
    flags[key.slice(2)] = value;
  }
  const pick = (/** @type {string} */ flag, /** @type {string} */ name) =>
    flags[flag] ?? env[name] ?? undefined;
  const port = Number(pick("port", "AB_PROXY_PORT"));
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error("ab-proxy: --port (or AB_PROXY_PORT) must be a port number");
  }
  const upstreamText = pick("upstream", "AB_PROXY_UPSTREAM");
  if (!upstreamText) throw new Error("ab-proxy: --upstream (or AB_PROXY_UPSTREAM) is required");
  const upstream = new URL(upstreamText);
  if (upstream.protocol !== "http:") {
    throw new Error("ab-proxy: the upstream is the local stack, plain http only");
  }
  const delayText = pick("delay", "AB_PROXY_DELAY_MS");
  const delayMs = delayText === undefined ? AB_PROXY_DELAY_MS : Number(delayText);
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new Error("ab-proxy: --delay (or AB_PROXY_DELAY_MS) must be a number of ms, 0 or more");
  }
  return { port, upstream, delayMs, log: pick("log", "AB_PROXY_LOG") ?? null };
}
