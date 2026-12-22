import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { missingWords } from "./approval-words";
import { keepsThePage, LostRows } from "./lost-rows";

// The barrels carry the modules' reads; only their words are used here.
vi.mock("server-only", () => ({}));

const Rows = ({ who }: { who: string }) => <li>{who}&apos;s leave</li>;
const load = () => Promise.resolve(Rows);

describe("the line in the place of rows whose file did not load", () => {
  it("says what is missing, as an alert, with one Try again", () => {
    const html = renderToStaticMarkup(
      <LostRows missing="2 leave requests" load={load} props={{ who: "Asha" }} />,
    );
    expect(html).toMatch(/^<li data-slot="rows-lost"/);
    expect(html).toMatch(/role="alert"[^>]*>.*Couldn&#x27;t load 2 leave requests\./);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain("Try again");
    expect(html).not.toContain("Asha");
  });

  it("has a card of its own where the rows bring theirs", () => {
    const html = renderToStaticMarkup(
      <LostRows missing="your client work" load={load} props={{ who: "Asha" }} card />,
    );
    expect(html).toMatch(/^<ul[^>]*><li data-slot="rows-lost"/);
  });

  it("stays out of the way while the rows are there", () => {
    const Kept = keepsThePage(Rows, load);
    expect(renderToStaticMarkup(<Kept who="Asha" missing="1 leave request" />)).toBe(
      "<li>Asha&#x27;s leave</li>",
    );
  });
});

describe("missingWords", () => {
  const counts = { early: 1, routine: 1, days: 1, requests: 1, notes: 1, claims: 1, tasks: 1 };
  const each = (count: number) =>
    missingWords(
      Object.fromEntries(Object.keys(counts).map((group) => [group, count])) as typeof counts,
    );

  it("counts one of each as one", () => {
    expect(each(1)).toEqual({
      early: "1 request to leave early",
      routine: "1 attendance day",
      days: "1 attendance day",
      requests: "1 leave request",
      notes: "1 extra work note",
      claims: "1 expense claim",
      tasks: "1 task to approve",
    });
  });

  it("and three as three", () => {
    expect(each(3)).toEqual({
      early: "3 requests to leave early",
      routine: "3 attendance days",
      days: "3 attendance days",
      requests: "3 leave requests",
      notes: "3 extra work notes",
      claims: "3 expense claims",
      tasks: "3 tasks to approve",
    });
  });
});
