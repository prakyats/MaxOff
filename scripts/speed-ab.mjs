#!/usr/bin/env node
// The CI speed A/B's verdict (`speed-ab` in .github/workflows/ci.yml; the rules and why:
// scripts/lib/speed-ab.mjs). Reads the probe's `--out` / `--pair-out` files and the two proxies'
// read logs; writes nothing but the job summary.
//
//   node scripts/speed-ab.mjs reprobe <head.json> <base.json>
//     prints the first run's failing routes, comma-separated (empty when none), for
//     `perf-probe --only`;
//   node scripts/speed-ab.mjs report --role owner --samples 5
//     --head1 head.json --base1 base.json [--head2 head-2.json --base2 base-2.json]
//     --reads-head head.log --reads-base base.log [--declared pr-body.md]
//     prints the tables (and adds them to $GITHUB_STEP_SUMMARY), one `::error::` per failing
//     route, and exits 1 when a route failed in both runs or a read differs that the PR's
//     `speed-ab-reads` block (in --declared, the PR description) does not declare.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

import {
  abReport,
  checkDeclaredReads,
  diffReads,
  judgeAb,
  parseDeclaredReads,
  parseReadLog,
  routesToReprobe,
  twoRunAb,
} from "./lib/speed-ab.mjs";

/** A probe's `--out` file. */
function run(file) {
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed.summary) || !Array.isArray(parsed.results)) {
    throw new Error(`${file} is not a perf-probe --out file.`);
  }
  return parsed;
}

const [mode, ...rest] = process.argv.slice(2);

if (mode === "reprobe") {
  const [head, base] = rest;
  if (!head || !base) throw new Error("usage: speed-ab.mjs reprobe <head.json> <base.json>");
  process.stdout.write(routesToReprobe(judgeAb(run(head), run(base))).join(",") + "\n");
} else if (mode === "report") {
  /** @type {Record<string, string>} */
  const args = {};
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i];
    const value = rest[i + 1];
    if (!key?.startsWith("--") || value === undefined) throw new Error(`bad argument ${key}`);
    args[key.slice(2)] = value;
  }
  for (const key of ["role", "head1", "base1", "reads-head", "reads-base"]) {
    if (!args[key]) throw new Error(`--${key} is required`);
  }
  const first = judgeAb(run(args.head1), run(args.base1));
  const reprobed = routesToReprobe(first);
  const second =
    args.head2 && args.base2 && existsSync(args.head2) && existsSync(args.base2)
      ? judgeAb(run(args.head2), run(args.base2))
      : null;
  if (reprobed.length > 0 && second === null) {
    process.stderr.write(
      "::warning title=Speed A/B::The first run found slower routes but no re-probe ran: they fail on one run.\n",
    );
  }
  const judgements = twoRunAb(first, second);
  const reads = diffReads(
    parseReadLog(readFileSync(args["reads-head"], "utf8")),
    parseReadLog(readFileSync(args["reads-base"], "utf8")),
  );
  const declared = parseDeclaredReads(
    args.declared && existsSync(args.declared) ? readFileSync(args.declared, "utf8") : "",
  );
  const { markdown, pass } = abReport({
    role: args.role,
    judgements,
    reprobed,
    reads,
    samples: Number(args.samples ?? 5),
    declared,
  });
  process.stdout.write(markdown + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  for (const j of judgements.filter((x) => x.verdict === "FAIL")) {
    process.stderr.write(
      `::error title=Speed A/B (${args.role})::${j.name}: ${j.reasons.join("; ")}\n`,
    );
  }
  const check = checkDeclaredReads(reads, declared, args.role);
  if (!check.ok) {
    process.stderr.write(
      `::error title=Speed A/B (${args.role})::${check.undeclared.length} read(s) differ and are not declared in the PR's speed-ab-reads block (table in the job summary).\n`,
    );
  }
  if (!pass) process.exitCode = 1;
} else {
  throw new Error("usage: speed-ab.mjs reprobe|report …");
}
