import { describe, expect, it } from "vitest";

import {
  AB_PROXY_DELAY_MS,
  abProxyOptions,
  abReport,
  checkDeclaredReads,
  diffReads,
  judgeAb,
  judgeAbRoute,
  lastByteP50,
  parseDeclaredReads,
  parseReadLog,
  routesToReprobe,
  twoRunAb,
} from "../scripts/lib/speed-ab.mjs";

/**
 * The CI speed A/B (`speed-ab` in ci.yml, owner-approved 3 Dec 2026): the head against its merge
 * base, CLAUDE.md's last-byte rule on fresh and kept-alive connections, the two-run rule, and the
 * reads by method and path.
 */
type Kind = "fresh" | "reused";

/** A probe run with one route: `fresh` and `reused` last-byte samples, and its summary row. */
function probe(
  route: string,
  totals: Partial<Record<Kind, number[]>>,
  row: { statusOk?: boolean; contentOk?: boolean; skip?: string; statuses?: string } = {},
) {
  const results = (["fresh", "reused"] as const).flatMap((kind) =>
    (totals[kind] ?? []).map((total) => ({ route, kind, status: 200, total })),
  );
  return {
    summary: [{ name: route, statusOk: true, contentOk: true, ...row }],
    results,
  };
}

const same = { fresh: [300, 310, 320], reused: [200, 210, 220] };

describe("lastByteP50", () => {
  it("is the probe's median of one route's samples on one kind of connection", () => {
    const run = probe("/today", same);
    expect(lastByteP50(run.results, "/today", "fresh")).toBe(310);
    expect(lastByteP50(run.results, "/today", "reused")).toBe(210);
    expect(lastByteP50(run.results, "/tasks", "fresh")).toBeUndefined();
  });
});

describe("judgeAbRoute: the last byte against the base", () => {
  it("passes a route within the rule on both connections", () => {
    const j = judgeAbRoute(
      "/today",
      probe("/today", same),
      probe("/today", { fresh: [290, 300, 305], reused: [190, 200, 205] }),
    );
    expect(j.verdict).toBe("PASS");
    expect(j.fresh).toMatchObject({ head: 310, base: 300, delta: 10 });
    expect(j.warm).toMatchObject({ head: 210, base: 200 });
  });

  it("fails a route whose fresh last byte is more than 100 ms slower", () => {
    const j = judgeAbRoute(
      "/today",
      probe("/today", { fresh: [1200, 1210, 1220], reused: [200, 200, 200] }),
      probe("/today", { fresh: [1100, 1100, 1100], reused: [200, 200, 200] }),
    );
    expect(j.verdict).toBe("FAIL");
    expect(j.reasons).toEqual(["fresh last byte +110 ms (+10 %)"]);
  });

  it("fails a kept-alive last byte more than 10 % and at least 50 ms slower, warns under 50 ms", () => {
    const slow = judgeAbRoute(
      "/tasks",
      probe("/tasks", { fresh: [400, 400, 400], reused: [360, 360, 360] }),
      probe("/tasks", { fresh: [400, 400, 400], reused: [300, 300, 300] }),
    );
    expect(slow.verdict).toBe("FAIL");
    expect(slow.reasons).toEqual(["kept-alive last byte +60 ms (+20 %)"]);
    const small = judgeAbRoute(
      "/tasks",
      probe("/tasks", { fresh: [400, 400, 400], reused: [140, 140, 140] }),
      probe("/tasks", { fresh: [400, 400, 400], reused: [100, 100, 100] }),
    );
    expect(small.verdict).toBe("WARN");
  });

  it("fails a route the head breaks while the base answers it; only shows one broken on both", () => {
    const broken = { statusOk: false, statuses: "500" };
    expect(judgeAbRoute("/me", probe("/me", same, broken), probe("/me", same)).verdict).toBe(
      "FAIL",
    );
    const both = judgeAbRoute("/me", probe("/me", same, broken), probe("/me", same, broken));
    expect(both.verdict).toBe("WARN");
    expect(both.reasons[0]).toContain("the base too");
  });

  it("judges the hosting routes on their status only", () => {
    const j = judgeAbRoute(
      "/api/warm",
      probe("/api/warm", { fresh: [900], reused: [900] }),
      probe("/api/warm", { fresh: [100], reused: [100] }),
    );
    expect(j.verdict).toBe("INFO");
  });

  it("skips a route the head skipped", () => {
    expect(
      judgeAbRoute("a client", probe("a client", {}, { skip: "no client" }), probe("x", {}))
        .verdict,
    ).toBe("SKIP");
  });
});

describe("the two-run rule", () => {
  const slowFirst = judgeAb(
    probe("/today", { fresh: [500, 500, 500], reused: [300, 300, 300] }),
    probe("/today", { fresh: [300, 300, 300], reused: [300, 300, 300] }),
  );

  it("re-probes only the routes the first run failed", () => {
    expect(routesToReprobe(slowFirst)).toEqual(["/today"]);
    expect(routesToReprobe(judgeAb(probe("/today", same), probe("/today", same)))).toEqual([]);
  });

  it("fails a route only when the re-probe fails it too", () => {
    const again = twoRunAb(slowFirst, slowFirst);
    expect(again[0]?.verdict).toBe("FAIL");
    const passed = twoRunAb(slowFirst, judgeAb(probe("/today", same), probe("/today", same)));
    expect(passed[0]?.verdict).toBe("PASS");
    expect(passed[0]?.firstRun?.verdict).toBe("FAIL");
  });

  it("keeps the first run's failure when no re-probe ran", () => {
    expect(twoRunAb(slowFirst, null)[0]?.verdict).toBe("FAIL");
  });
});

describe("the reads", () => {
  it("counts each proxy log line by method and path, the query left out", () => {
    const counts = parseReadLog(
      "GET /rest/v1/members?id=eq.1\nGET /rest/v1/members?id=eq.2\nPOST /rest/v1/rpc/session_bundle\n\n",
    );
    expect(Object.fromEntries(counts)).toEqual({
      "GET /rest/v1/members": 2,
      "POST /rest/v1/rpc/session_bundle": 1,
    });
  });

  it("is the same when both builds read alike, and names each difference", () => {
    const base = parseReadLog("GET /rest/v1/a\nGET /rest/v1/b\n");
    expect(diffReads(parseReadLog("GET /rest/v1/b\nGET /rest/v1/a\n"), base).same).toBe(true);
    const diff = diffReads(parseReadLog("GET /rest/v1/a\nGET /rest/v1/a\nGET /rest/v1/c\n"), base);
    expect(diff).toEqual({
      headTotal: 3,
      baseTotal: 2,
      same: false,
      rows: [
        { key: "GET /rest/v1/a", head: 2, base: 1 },
        { key: "GET /rest/v1/b", head: 0, base: 1 },
        { key: "GET /rest/v1/c", head: 1, base: 0 },
      ],
    });
  });
});

describe("abReport", () => {
  const reads = diffReads(parseReadLog("GET /a\n"), parseReadLog("GET /a\n"));

  it("passes with every route within the rule and the reads identical", () => {
    const { pass, markdown } = abReport({
      role: "owner",
      judgements: judgeAb(probe("/today", same), probe("/today", same)),
      reprobed: [],
      reads,
      samples: 5,
    });
    expect(pass).toBe(true);
    expect(markdown).toContain("**PASS**");
    expect(markdown).toContain("**Reads identical**: 1 each");
  });

  it("fails on a route slow twice, and on reads that differ", () => {
    const slow = judgeAb(
      probe("/today", { fresh: [500, 500, 500], reused: [300, 300, 300] }),
      probe("/today", { fresh: [300, 300, 300], reused: [300, 300, 300] }),
    );
    expect(
      abReport({
        role: "admin",
        judgements: twoRunAb(slow, slow),
        reprobed: ["/today"],
        reads,
        samples: 5,
      }).pass,
    ).toBe(false);
    const other = abReport({
      role: "staff",
      judgements: judgeAb(probe("/today", same), probe("/today", same)),
      reprobed: [],
      reads: diffReads(parseReadLog("GET /a\nGET /b\n"), parseReadLog("GET /a\n")),
      samples: 5,
    });
    expect(other.pass).toBe(false);
    expect(other.markdown).toContain("| `GET /b` | 0 | 1 | +1 |");
  });
});

describe("abProxyOptions", () => {
  it("takes flags first, then the environment, with a 150 ms default delay", () => {
    const options = abProxyOptions(["--port", "8101", "--upstream", "http://127.0.0.1:54321"], {});
    expect(options.port).toBe(8101);
    expect(options.upstream.origin).toBe("http://127.0.0.1:54321");
    expect(options.delayMs).toBe(AB_PROXY_DELAY_MS);
    expect(AB_PROXY_DELAY_MS).toBe(150);
    expect(options.log).toBeNull();
    const fromEnv = abProxyOptions(["--delay", "0"], {
      AB_PROXY_PORT: "8102",
      AB_PROXY_UPSTREAM: "http://127.0.0.1:54321",
      AB_PROXY_DELAY_MS: "300",
      AB_PROXY_LOG: "head.log",
    });
    expect(fromEnv).toMatchObject({ port: 8102, delayMs: 0, log: "head.log" });
  });

  it("refuses a missing port or upstream, a non-http upstream and a negative delay", () => {
    expect(() => abProxyOptions([], { AB_PROXY_UPSTREAM: "http://127.0.0.1:1" })).toThrow();
    expect(() => abProxyOptions(["--port", "1"], {})).toThrow();
    expect(() =>
      abProxyOptions(["--port", "1", "--upstream", "https://x.supabase.co"], {}),
    ).toThrow();
    expect(() =>
      abProxyOptions(["--port", "1", "--upstream", "http://127.0.0.1:1", "--delay", "-5"], {}),
    ).toThrow();
  });
});

describe("declared read changes (speed-ab-reads, owner 3 Dec 2026)", () => {
  const body = [
    "The release adds the month read.",
    "",
    "```speed-ab-reads:",
    "+ POST /rest/v1/rpc/today_summary",
    "- /rest/v1/tasks",
    "+ [owner] GET /rest/v1/rpc/revenue_month",
    "```",
  ].join("\n");

  it("reads the fenced block: sign, optional role and method, the path without its query", () => {
    expect(
      parseDeclaredReads(body).map(({ sign, role, method, path }) => ({
        sign,
        role,
        method,
        path,
      })),
    ).toEqual([
      { sign: "+", role: null, method: "POST", path: "/rest/v1/rpc/today_summary" },
      { sign: "-", role: null, method: null, path: "/rest/v1/tasks" },
      { sign: "+", role: "owner", method: "GET", path: "/rest/v1/rpc/revenue_month" },
    ]);
    expect(parseDeclaredReads("no block here")).toEqual([]);
    expect(() => parseDeclaredReads("```speed-ab-reads\nmore tasks\n```")).toThrow(/cannot read/);
  });

  const reads = (head: Record<string, number>, base: Record<string, number>) =>
    diffReads(new Map(Object.entries(head)), new Map(Object.entries(base)));

  it("passes when every difference is declared the right way; an unseen declaration only reports", () => {
    const diff = reads(
      { "POST /rest/v1/rpc/today_summary": 1, "GET /rest/v1/tasks": 1 },
      { "GET /rest/v1/tasks": 3 },
    );
    const crew = checkDeclaredReads(diff, parseDeclaredReads(body), "staff");
    expect(crew.ok).toBe(true);
    expect(crew.declared).toHaveLength(2);
    expect(crew.unseen).toEqual([]);
    const owner = checkDeclaredReads(diff, parseDeclaredReads(body), "owner");
    expect(owner.ok).toBe(true);
    expect(owner.unseen.map((d) => d.path)).toEqual(["/rest/v1/rpc/revenue_month"]);
  });

  it("fails on a difference nobody declared, or declared the other way", () => {
    const extra = reads({ "GET /rest/v1/members": 2 }, { "GET /rest/v1/members": 1 });
    expect(checkDeclaredReads(extra, parseDeclaredReads(body), "staff").ok).toBe(false);
    const wrongWay = reads({ "GET /rest/v1/tasks": 4 }, { "GET /rest/v1/tasks": 3 });
    const check = checkDeclaredReads(wrongWay, parseDeclaredReads(body), "staff");
    expect(check.ok).toBe(false);
    expect(check.undeclared.map((row) => row.key)).toEqual(["GET /rest/v1/tasks"]);
  });

  it("the summary lists the declared lines, marks undeclared reads, and passes on a declared diff", () => {
    const diff = reads({ "POST /rest/v1/rpc/today_summary": 1 }, {});
    const declared = parseDeclaredReads(body);
    const { markdown, pass } = abReport({
      role: "staff",
      judgements: [],
      reprobed: [],
      reads: diff,
      samples: 5,
      declared,
    });
    expect(pass).toBe(true);
    expect(markdown).toContain("reads differ only as declared");
    expect(markdown).toContain("`+ POST /rest/v1/rpc/today_summary`");
    const undeclared = abReport({
      role: "staff",
      judgements: [],
      reprobed: [],
      reads: diff,
      samples: 5,
    });
    expect(undeclared.pass).toBe(false);
    expect(undeclared.markdown).toContain("| **no** |");
    expect(undeclared.markdown).toContain(
      "Declared read changes (`speed-ab-reads` in the PR description): none.",
    );
  });
});
