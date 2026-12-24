import { describe, expect, it } from "vitest";

import { alertEntries, type AlertLine, type AmongOthers } from "../domain/calm-lines";

/** A line; `together` = what one person did that day, by which lines fold together. */
function line(
  id: string,
  together: string | null = null,
  { told, ...over }: Partial<AlertLine> & { told?: Partial<AmongOthers> } = {},
): AlertLine {
  return {
    id,
    createdAt: `2026-12-23T05:00:00.${id}`,
    opens: true,
    runSize: 1,
    unread: true,
    waiting: false,
    actor: null,
    title: `title ${id}`,
    detail: null,
    count: null,
    kin: together,
    more: false,
    among: together
      ? {
          key: together,
          record: `record ${id}`,
          line: `${together} {n} things`,
          name: `name ${id}`,
          detail: `more ${id}`,
          ...told,
        }
      : null,
    ...over,
  };
}
const shape = (lines: AlertLine[]) =>
  alertEntries(lines).map((entry) =>
    entry.kind === "one"
      ? entry.id
      : [entry.title, entry.detail, entry.lines.map((each) => each.id)],
  );

describe("one person's alerts of one kind on one day are one line (owner 23 Dec 2026)", () => {
  it("folds two or more where the newest stands, wherever the others came that day", () => {
    expect(
      shape([
        line("1"),
        line("2", "Asha did"),
        line("3", "Ravi did"),
        line("4", "Asha did"),
        line("5"),
      ]),
    ).toEqual(["1", ["Asha did 2 things", "name 2, name 4", ["2", "4"]], "3", "5"]);
  });

  it("leaves one alone, in its own words", () => {
    const [entry] = alertEntries([line("1", "Asha did")]);
    expect(entry).toMatchObject({ kind: "one", id: "1", line: { title: "title 1", detail: null } });
  });

  it("says what is in it by the names, or by what there is to do; each keeps its own under it", () => {
    const amounts = (id: string) => line(id, "Asha added", { told: { note: "Set the amounts" } });
    const [entry] = alertEntries([amounts("1"), amounts("2")]);
    expect(entry).toMatchObject({
      kind: "many",
      id: "Asha added",
      createdAt: "2026-12-23T05:00:00.1",
      detail: "Set the amounts",
      lines: [
        { id: "1", title: "name 1", detail: "more 1" },
        { id: "2", title: "name 2", detail: "more 2" },
      ],
    });
  });

  it("is the same line, grown, once Show older brings the rest", () => {
    const first = [line("1", "Asha did"), line("2", "Asha did")];
    const [before] = alertEntries(first);
    const [after, ...rest] = alertEntries([...first, line("3", "Asha did"), line("4")]);
    expect(after).toMatchObject({ id: before?.id, title: "Asha did 3 things" });
    expect(rest.map((entry) => entry.id)).toEqual(["4"]);
  });
});

describe("a line counts things, not alerts", () => {
  it("counts and names a record once; two alerts about one record stay two lines", () => {
    const about = (id: string, record: string) =>
      line(id, "Kiran did", { told: { record, name: record } });
    expect(shape([about("1", "A"), about("2", "B"), about("3", "A")])).toEqual([
      ["Kiran did 2 things", "A, B", ["1", "2", "3"]],
    ]);
    expect(shape([about("1", "A"), about("2", "A")])).toEqual(["1", "2"]);
  });

  it("adds up what each brings, the same project twice included", () => {
    const brings = (id: string, adds: number) =>
      line(id, "Asha added", { told: { record: "Reels", adds, note: "Set their prices" } });
    expect(shape([brings("1", 5), brings("2", 3)])).toEqual([
      ["Asha added 8 things", "Set their prices", ["1", "2"]],
    ]);
    expect(shape([brings("1", 5)])).toEqual(["1"]);
  });

  it("says what is true of all of them, and a name as the line has it", () => {
    const done = (id: string, listed?: string) =>
      line(id, "Done", { told: { each: "Approved by the Owner", ...(listed ? { listed } : {}) } });
    expect(shape([done("1", "A (late)"), done("2")])).toEqual([
      ["Done 2 things", "Approved by the Owner · A (late), name 2", ["1", "2"]],
    ]);
  });
});

describe("a number is only said as far as it is known", () => {
  const did = (id: string, more: boolean, kin = "Asha did") => line(id, "Asha did", { more, kin });

  it("says 2+ while older ones of that day are still to come, and the number once they are in", () => {
    const first = [did("1", true), line("2"), did("3", true)];
    expect(shape(first)).toEqual([["Asha did 2+ things", "name 1, name 3, …", ["1", "3"]], "2"]);
    expect(shape([...first, did("4", false)])[0]).toEqual([
      "Asha did 3 things",
      "name 1, name 3, name 4",
      ["1", "3", "4"],
    ]);
  });

  it("asks the last one shown: all the others that day may be here already", () => {
    expect(shape([did("1", true), did("2", false)])).toEqual([
      ["Asha did 2 things", "name 1, name 2", ["1", "2"]],
    ]);
    // Another answer of the same kind stands last, and there is more after it: it may be of this line.
    const refused = line("3", "Asha refused", { more: true, kin: "Asha did" });
    expect(shape([did("1", true), did("2", true), refused])[0]).toEqual([
      "Asha did 2+ things",
      "name 1, name 2, …",
      ["1", "2"],
    ]);
  });
});
