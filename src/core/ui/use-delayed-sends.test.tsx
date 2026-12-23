import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { DelayedSends } from "./delayed-sends";
import { useDelayedSends } from "./use-delayed-sends";

describe("useDelayedSends", () => {
  it("sends what was tapped before any effect has run", () => {
    const sent: string[] = [];
    const made: DelayedSends[] = [];
    function List() {
      made.push(useDelayedSends((id) => sent.push(id)));
      return null;
    }
    // This render never runs an effect: the moment between a row being drawn and its effects.
    renderToStaticMarkup(<List />);
    made[0]?.schedule("a");
    made[0]?.flush();
    expect(sent).toEqual(["a"]);
  });
});
