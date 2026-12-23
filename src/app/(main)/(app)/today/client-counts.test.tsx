import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ClientCounts } from "./client-counts";

// The barrel carries the module's reads; only the words run here.
vi.mock("server-only", () => ({}));

const line = (overdue: number, open: number, done: string | null) =>
  renderToStaticMarkup(<ClientCounts overdue={overdue} open={open} done={done} />)
    .replace(/<[^>]+>/g, "")
    .replace(/\u00a0/g, " ");

describe("My clients on the Admin's Today: what is late, then both counts (owner 17 Dec 2026)", () => {
  it("says the open tasks and the deliverables done", () => {
    expect(line(0, 2, "Deliverables 4/6 done")).toBe("2 open tasks · Deliverables 4/6 done");
    expect(line(0, 1, "Deliverables 0/1 done")).toBe("1 open task · Deliverables 0/1 done");
    expect(line(0, 0, "Deliverables 9/12 done")).toBe("0 open tasks · Deliverables 9/12 done");
  });

  it("puts what is late first, as a red dot and words, and keeps both counts", () => {
    expect(line(1, 3, "Deliverables 4/6 done")).toBe(
      "1 overdue · 3 open tasks · Deliverables 4/6 done",
    );
    expect(renderToStaticMarkup(<ClientCounts overdue={1} open={3} done={null} />)).toContain(
      'data-tone="danger"',
    );
  });

  it("leaves the deliverables out when the client has none now", () => {
    expect(line(0, 3, null)).toBe("3 open tasks");
    expect(line(2, 3, null)).toBe("2 overdue · 3 open tasks");
  });
});
