import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FileDetails } from "../components/file-details";
import { FileRows } from "../components/file-rows";
import { type ListedFile, uploadRows } from "../domain/rows";

const file = (more: Partial<ListedFile> = {}): ListedFile => ({
  id: "f1",
  name: "reel.mp4",
  driveName: null,
  relativePath: "",
  size: 1024 ** 2,
  state: "done",
  failedReason: null,
  stuck: false,
  atLimit: false,
  mine: false,
  by: "Rohan",
  at: "5:38 pm",
  href: null,
  afterHandin: false,
  redo: false,
  redoneIn: null,
  canLeaveOut: false,
  canPutBack: false,
  canRetry: false,
  leftOutBy: null,
  careful: false,
  note: null,
  ...more,
});
const nothing = () => undefined;
const card = (one: ListedFile, full: boolean) =>
  renderToStaticMarkup(
    <FileRows
      rows={uploadRows({ listed: [one], sending: [], leaving: new Set(), open: false })}
      recent={new Set()}
      full={full}
      naming
      onOpen={nothing}
      onLeave={nothing}
      onAgain={nothing}
    />,
  );

describe("a file that came after Mark done", () => {
  it("says so on its row: to the Crew, to a reviewer, and in the panel", () => {
    const late = file({ afterHandin: true });
    const panel = renderToStaticMarkup(
      <FileDetails
        rows={uploadRows({ listed: [late], sending: [], leaving: new Set(), open: false })}
        onLeave={nothing}
        onAgain={nothing}
      />,
    );
    for (const drawn of [card({ ...late, mine: true }, true), card(late, false), panel])
      expect(drawn).toContain("Arrived after Mark done");
    expect(card(file(), false)).not.toContain("Arrived after Mark done");
  });
});
