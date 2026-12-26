import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";

import { SCRUBBED, scrubBreadcrumb, scrubEvent, scrubString, scrubUrl, scrubValue } from "./scrub";

describe("scrubString", () => {
  it("replaces rupee amounts and keeps the rest of the message", () => {
    expect(scrubString("Paid ₹12,000 on Monday")).toBe(`Paid ${SCRUBBED} on Monday`);
    expect(scrubString("Rs. 500 due")).toBe(`${SCRUBBED} due`);
    expect(scrubString("Rs 500")).toBe(SCRUBBED);
    expect(scrubString("Total INR 12,000")).toBe(`Total ${SCRUBBED}`);
    expect(scrubString("₹")).toBe(SCRUBBED);
  });

  it("replaces email addresses and Indian phone numbers", () => {
    expect(scrubString("Key (email)=(a.b+c@pixora.in) already exists")).toBe(
      `Key (email)=(${SCRUBBED}) already exists`,
    );
    expect(scrubString("Call +91 98765 43210".replace(" 43210", "43210"))).toBe(`Call ${SCRUBBED}`);
    expect(scrubString("Phone 9876543210 invalid")).toBe(`Phone ${SCRUBBED} invalid`);
  });

  it("replaces a phone number however it is spaced, and one from another country", () => {
    for (const phone of [
      "98765 43210",
      "+91 98765-43210",
      "+919876543210",
      "919876543210",
      "098765 43210",
      "9876 543 210",
      "(98765) 43210",
      "(080) 41234567",
      "022-2345 6789",
      "0484 2345678",
      "+44 20 7946 0958",
      "98765  43210",
      "98765.43210",
      "98765/43210",
      "04842345678",
    ]) {
      expect(scrubString(`Call ${phone} now`), phone).toBe(`Call ${SCRUBBED} now`);
    }
  });

  it("replaces an amount written with no sign", () => {
    for (const amount of ["12,000", "1,20,000.50", "500/-", "2.5 lakh", "3 crores"]) {
      expect(scrubString(`Paid ${amount} on Monday`), amount).toBe(`Paid ${SCRUBBED} on Monday`);
    }
  });

  it("replaces quoted values and a row's values, and keeps the names of code", () => {
    const cases: [string, string][] = [
      [
        'invalid input syntax for type uuid: "asha"',
        `invalid input syntax for type uuid: "${SCRUBBED}"`,
      ],
      ["No task called 'Asha's reel' here", `No task called '${SCRUBBED}' here`],
      ["No client “Sharma Wedding”", `No client “${SCRUBBED}”`],
      ["Key (name)=(Sharma (Pune)) already exists.", `Key (name)=(${SCRUBBED}) already exists.`],
      ["Failing row contains (7, Asha Rao, null).", `Failing row contains (${SCRUBBED}).`],
      ["Failing row contains (7, Asha Ra", `Failing row contains (${SCRUBBED})`],
      [
        `Unexpected token 'A', "Asha Rao i"... is not valid JSON`,
        `Unexpected token '${SCRUBBED}', "${SCRUBBED}"... is not valid JSON`,
      ],
      // A quote that closes on another line, or never.
      ['No task called "Asha\nRao" here', `No task called "${SCRUBBED}" here`],
      ['No task called "Asha Rao', `No task called "${SCRUBBED}"`],
      [
        'column "title" is long: "Asha\nRao" and "Ravi"',
        `column "title" is long: "${SCRUBBED}" and "${SCRUBBED}"`,
      ],
      ["No task called “Asha\nRao” here", `No task called "${SCRUBBED}" here`],
      ["No task called ‘Asha\nRao’ here", `No task called "${SCRUBBED}" here`],
      // What is set aside comes back in its own place, also past a quote that swallowed one.
      [
        'insert "Asha\nrelation "tasks" Rao" broke constraint "clients_name_key"',
        `insert "${SCRUBBED}" broke constraint "clients_name_key"`,
      ],
      // A row's values over two lines.
      [
        "Key (full_name)=(Asha\nRao) already exists.",
        `Key (full_name)=(${SCRUBBED}) already exists.`,
      ],
      ["Failing row contains (1, Asha\nRao", `Failing row contains (${SCRUBBED})`],
    ];
    for (const [text, expected] of cases) expect(scrubString(text)).toBe(expected);
    for (const kept of [
      'duplicate key value violates unique constraint "clients_name_key"',
      'null value in column "title" of relation "tasks" violates not-null constraint',
      "Could not find the 'full_name' column of 'members' in the schema cache",
      "Cannot read properties of undefined (reading 'map')",
      "Cannot destructure property 'rows' of 'data' as it is undefined.",
      "Failed to execute 'insertBefore' on 'Node': The node is not a child of this node.",
      "undefined is not an object (evaluating 'e.list.map((t) => t.id)')",
      "undefined is not an object (evaluating 'n=(0,a.b)(e)')",
      "Could not find a relationship between 'tasks' and 'members' in the schema cache",
      'record "new" has no field "client_id"',
      'column reference "id" is ambiguous',
      "Unexpected token '<'",
      "The app can't reach the server and won't retry",
    ]) {
      expect(scrubString(kept)).toBe(kept);
    }
  });

  it("cuts a file's own name from its storage address", () => {
    const key = "3f1c2a9e-1b2c-4d3e-8f90-123456789abc/2026/12/7a1c2a9e-1b2c-4d3e-8f90-123456789abc";
    expect(
      scrubString(`PutObject failed (403): <Key>maxoff/${key}/Asha's #1 photo.jpg</Key>`),
    ).toBe(`PutObject failed (403): <Key>maxoff/${key}/${SCRUBBED}</Key>`);
    expect(scrubUrl(`https://r2.example/maxoff/${key}/Asha%20Rao.jpg?X-Amz-Signature=1`)).toBe(
      `https://r2.example/maxoff/${key}/${SCRUBBED}`,
    );
    expect(scrubUrl("https://files.example/Asha%20Rao/list")).toBe(
      `https://files.example/${SCRUBBED}/list`,
    );
  });

  it("reads the start of a very long text, and at once", () => {
    for (const long of ["a".repeat(500_000), "1,".repeat(250_000), '"'.repeat(500_001)]) {
      const started = performance.now();
      expect(scrubString(`Asha's file: "Rao" ${long}`)).toContain(`"${SCRUBBED}"`);
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  });

  it("keeps ordinary text, ids and short numbers", () => {
    for (const id of [
      "/tasks/98765432-1098-4765-8432-109876543210",
      "10000000-0000-4000-8000-000000000001 at 2026-12-22 21:10:05",
    ]) {
      expect(scrubString(id)).toBe(id);
    }
    expect(scrubString("Shoot at Rsvp Studio")).toBe("Shoot at Rsvp Studio");
    expect(scrubString("Task Noted")).toBe("Task Noted");
    expect(scrubString("task 12345 in state submitted")).toBe("task 12345 in state submitted");
  });
});

// Made-up values in Google's shapes; none was ever issued.
const DRIVE_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

describe("Google Drive access and links (v5.5)", () => {
  it.each([
    ["Bearer ya29.a0AfB_byC-example.token_123 was refused", `Bearer ${SCRUBBED} was refused`],
    ["refresh 1//0gExample-refresh_token failed", `refresh ${SCRUBBED} failed`],
    ["secret GOCSPX-abc_DEF-123", `secret ${SCRUBBED}`],
    ["sealed v1.AbCdEfGhIjKlMnOp.QrStUvWxYz0123456789 unreadable", `sealed ${SCRUBBED} unreadable`],
    [`File not found: ${DRIVE_ID}.`, `File not found: ${SCRUBBED}.`],
    [`q='${DRIVE_ID}' in parents`, `q='${SCRUBBED}' in parents`],
    [
      `pasted https://drive.google.com/drive/folders/${DRIVE_ID}?resourcekey=0-abc today`,
      `pasted ${SCRUBBED} today`,
    ],
    ["see https://docs.google.com/document/d/short/edit", `see ${SCRUBBED}`],
    [
      "PUT https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=AB12 lost",
      `PUT ${SCRUBBED} lost`,
    ],
  ])("scrubs %s", (text, kept) => {
    expect(scrubString(text)).toBe(kept);
  });

  it("keeps MaxOff's own ids and names, which a report needs", () => {
    for (const text of [
      "/tasks/3f2b8c1e-9d4a-4e6b-8f10-2a7c5d9e0b31",
      "handin_left_out_finished: permission denied",
      "relation v50_handin_trash_one_folder does not exist",
      "drive_store_access_token: canceling statement due to statement timeout",
    ]) {
      expect(scrubString(text)).toBe(text);
    }
  });

  it("takes a Drive id out of a network breadcrumb's path", () => {
    const crumb = scrubBreadcrumb({
      category: "fetch",
      data: {
        method: "GET",
        status_code: 404,
        url: `https://www.googleapis.com/drive/v3/files/${DRIVE_ID}?fields=id`,
      },
    });
    expect(JSON.stringify(crumb)).not.toContain(DRIVE_ID);
    expect(crumb?.data?.url).toBe(`https://www.googleapis.com/drive/v3/files/${SCRUBBED}`);
    // The Node SDK's own shape: the query sits beside the address.
    const http = scrubBreadcrumb({
      category: "http",
      data: {
        "http.query": `?q=%27${DRIVE_ID}%27%20in%20parents`,
        url: `https://www.googleapis.com/drive/v3/files/${DRIVE_ID}/copy`,
      },
    });
    expect(JSON.stringify(http)).not.toContain(DRIVE_ID.slice(1));
  });
});

describe("scrubUrl", () => {
  it("drops query strings and fragments", () => {
    expect(scrubUrl("https://maxoff.example/reports?client=Acme&min_amount=5000#x")).toBe(
      "https://maxoff.example/reports",
    );
    expect(scrubUrl("/search?q=%E2%82%B912000")).toBe("/search");
    expect(scrubUrl("/tasks/42")).toBe("/tasks/42");
  });

  it("scrubs a string that is not a URL at all", () => {
    expect(scrubUrl("http://")).toBe(SCRUBBED);
  });
});

describe("scrubValue", () => {
  it("replaces financial and personal keys at any depth, in objects and arrays", () => {
    const input = {
      task: { title: "Edit reel", client: "Acme" },
      project: { billing_category: "retainer", items: [{ id: 1, amount: 5000 }] },
      meta: { nested: { deeper: { totalValue: 12 } } },
      rates: [{ rate: 1 }],
    };
    expect(scrubValue(input)).toEqual({
      task: { title: SCRUBBED, client: SCRUBBED },
      project: { billing_category: SCRUBBED, items: [{ id: 1, amount: SCRUBBED }] },
      meta: { nested: { deeper: { totalValue: SCRUBBED } } },
      rates: SCRUBBED,
    });
  });

  it("scrubs strings wherever they sit", () => {
    expect(scrubValue({ message: "a@b.co paid ₹5", list: ["Rs 9"] })).toEqual({
      message: `${SCRUBBED} paid ${SCRUBBED}`,
      list: [SCRUBBED],
    });
  });

  it("leaves numbers, booleans and null alone", () => {
    expect(scrubValue({ count: 3, ok: true, none: null })).toEqual({
      count: 3,
      ok: true,
      none: null,
    });
  });

  it("stops at a depth limit instead of recursing forever", () => {
    type Deep = { next?: Deep };
    const deep: Deep = {};
    let cursor = deep;
    for (let i = 0; i < 20; i += 1) {
      cursor.next = {};
      cursor = cursor.next;
    }
    expect(JSON.stringify(scrubValue(deep))).toContain(SCRUBBED);
  });
});

describe("scrubBreadcrumb", () => {
  it("keeps only method, status and path on network breadcrumbs", () => {
    const crumb: Breadcrumb = {
      category: "fetch",
      data: {
        method: "POST",
        status_code: 200,
        url: "https://x.supabase.co/rest/v1/items?amount=gt.5000",
        request_body: '{"amount":1}',
        response_body_size: 12,
      },
    };
    expect(scrubBreadcrumb(crumb)?.data).toEqual({
      method: "POST",
      status_code: 200,
      url: "https://x.supabase.co/rest/v1/items",
    });
  });

  it("reduces navigation breadcrumbs to paths", () => {
    const crumb: Breadcrumb = {
      category: "navigation",
      data: { from: "/reports?client=Acme", to: "/tasks/1?value=9" },
    };
    expect(scrubBreadcrumb(crumb)?.data).toEqual({ from: "/reports", to: "/tasks/1" });
  });

  it("scrubs keys and messages on other breadcrumbs", () => {
    const crumb: Breadcrumb = {
      category: "sentry.event",
      message: "Error: paid ₹4,000",
      data: { label: "Approve", amount: 4000, state: "submitted" },
    };
    expect(scrubBreadcrumb(crumb)).toEqual({
      category: "sentry.event",
      message: `Error: paid ${SCRUBBED}`,
      data: { label: SCRUBBED, amount: SCRUBBED, state: "submitted" },
    });
  });

  it("keeps the server SDK's requests to method, status and path too (its category is http)", () => {
    const crumb: Breadcrumb = {
      category: "http",
      type: "http",
      data: {
        "http.method": "GET",
        status_code: 200,
        url: "https://x.supabase.co/rest/v1/members",
        "http.query": "?full_name=ilike.*asha*",
      },
    };
    expect(scrubBreadcrumb(crumb)?.data).toEqual({
      method: "GET",
      status_code: 200,
      url: "https://x.supabase.co/rest/v1/members",
    });
  });

  it("leaves out what was logged", () => {
    const crumb: Breadcrumb = {
      category: "console",
      message: "Asha",
      data: { arguments: ["Asha"] },
    };
    expect(scrubBreadcrumb(crumb)).toBeNull();
    expect(scrubEvent({ type: undefined, breadcrumbs: [crumb] }).breadcrumbs).toEqual([]);
  });

  it("says a tap by tag and data-slot, read from the element, and never by its label", () => {
    const element = (tagName: string, attributes: Record<string, string>, parentNode?: object) => ({
      tagName,
      parentNode,
      getAttribute: (name: string) => attributes[name] ?? null,
    });
    const page = element("MAIN", { "data-slot": "task-page" }, element("BODY", {}));
    const plain = element("DIV", { "aria-label": "Asha Rao" }, page);
    const target = element(
      "BUTTON",
      {
        "data-slot": "row-menu",
        "aria-label": "Actions for Asha Rao",
        title: "Asha Rao",
        name: "asha",
      },
      plain,
    );
    const crumb: Breadcrumb = {
      category: "ui.click",
      message: 'div[aria-label="Asha Rao"] > button[aria-label="Actions for Asha Rao"]',
      data: { "ui.component_name": "Asha" },
    };
    const tapped = scrubBreadcrumb(crumb, { event: { target } });
    expect(tapped).toEqual({
      category: "ui.click",
      message: 'main[data-slot="task-page"] > button[data-slot="row-menu"]',
    });
    // The event's own pass has no element: a line already in that shape stays, any other goes.
    expect(scrubBreadcrumb(tapped!)).toEqual(tapped);
    expect(scrubBreadcrumb(crumb)).toEqual({ category: "ui.click", message: SCRUBBED });
  });
});

describe("scrubEvent", () => {
  it("drops request bodies, form data, cookies, headers and the query string", () => {
    const event: ErrorEvent = {
      type: undefined,
      request: {
        url: "https://maxoff.example/tasks?value=9",
        method: "POST",
        data: { amount: 1, note: "x" },
        cookies: { session: "abc" },
        headers: { authorization: "Bearer x" },
        query_string: "value=9",
      },
    };
    expect(scrubEvent(event).request).toEqual({
      url: "https://maxoff.example/tasks",
      method: "POST",
    });
  });

  it("reduces the user to a member id only", () => {
    const event: ErrorEvent = {
      type: undefined,
      user: { id: "m1", email: "a@b.c", username: "a", ip_address: "1.2.3.4" },
    };
    expect(scrubEvent(event).user).toEqual({ id: "m1" });
    expect(scrubEvent({ type: undefined, user: { email: "a@b.c" } }).user).toEqual({});
  });

  it("scrubs extra, contexts, tags, breadcrumbs, message and exception values", () => {
    const event: ErrorEvent = {
      type: undefined,
      message: "Item worth ₹10",
      extra: { item: { id: 7, price: 10 } },
      contexts: { form: { revenue: 1, note: "ok" } },
      tags: { runtime: "server", billing: "x" },
      breadcrumbs: [{ category: "log", data: { amount: 2 } }],
      exception: {
        values: [
          { type: "Error", value: "duplicate key: Key (email)=(a@b.co) exists" },
          { type: "Error" },
        ],
      },
    };
    const out = scrubEvent(event);
    expect(out.message).toBe(`Item worth ${SCRUBBED}`);
    expect(out.extra).toEqual({ item: { id: 7, price: SCRUBBED } });
    expect(out.contexts).toEqual({ form: { revenue: SCRUBBED, note: SCRUBBED } });
    expect(out.tags).toEqual({ runtime: "server", billing: SCRUBBED });
    expect(out.breadcrumbs).toEqual([{ category: "log", data: { amount: SCRUBBED } }]);
    expect(out.exception?.values).toEqual([
      { type: "Error", value: `duplicate key: Key (email)=(${SCRUBBED}) exists` },
      { type: "Error" },
    ]);
  });

  it("does not mutate the original event", () => {
    const event: ErrorEvent = { type: undefined, extra: { amount: 1 } };
    scrubEvent(event);
    expect(event.extra).toEqual({ amount: 1 });
  });
});

describe("URL keys inside contexts and extra", () => {
  it("reduces contexts.nextjs.request_path to the path (the query string carried a secret on staging)", () => {
    const event = scrubEvent({
      type: undefined,
      contexts: {
        nextjs: {
          request_path: "/diagnostics/sentry?secret=querystring-leak-check&email=a@b.co",
          router_path: "/diagnostics/sentry",
        },
      },
      extra: { href: "https://maxoff.example/today?filter=₹500" },
    });
    expect(event.contexts?.nextjs).toEqual({
      request_path: "/diagnostics/sentry",
      router_path: "/diagnostics/sentry",
    });
    expect(event.extra).toEqual({ href: "https://maxoff.example/today" });
  });
});
