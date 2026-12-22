import { describe, expect, it } from "vitest";

import { ASK_AGAIN_MS, lostParts } from "./lost-parts";

/** The watch on a connection and a server the test plays; every question waits for its answer. */
function setUp({ online = true } = {}) {
  const state = { online, now: 1_000, announced: 0 };
  const questions: ((answer: boolean | null) => void)[] = [];
  const parts = lostParts({
    ask: () => new Promise((resolve) => questions.push(resolve)),
    announce: () => state.announced++,
    online: () => state.online,
    now: () => state.now,
  });
  /** The server answers its last question: another build, the same one, or nothing. */
  const answer = async (value: boolean | null) => {
    questions.at(-1)?.(value);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { state, questions, parts, answer };
}

describe("lostParts", () => {
  it("announces the update only when the server runs another build", async () => {
    const same = setUp();
    same.parts.lost();
    await same.answer(false);
    expect(same.state.announced).toBe(0);

    const newer = setUp();
    newer.parts.lost();
    expect(newer.state.announced, "never before the answer").toBe(0);
    await newer.answer(true);
    expect(newer.state.announced).toBe(1);
  });

  it("asks once for a page's worth of lost parts, and not while an answer is slow", async () => {
    const { state, questions, parts, answer } = setUp();
    for (let part = 0; part < 7; part++) parts.lost();
    expect(questions).toHaveLength(1);
    // Slow: well past the spacing, the first question is still out, so no second one.
    state.now += ASK_AGAIN_MS * 3;
    parts.lost();
    expect(questions).toHaveLength(1);
    await answer(false);
    expect(state.announced).toBe(0);
  });

  it("with no answer it says nothing and never asks in a row", async () => {
    const { state, questions, parts, answer } = setUp();
    parts.lost();
    await answer(null);
    parts.lost();
    parts.lost();
    expect(questions, "a failing server is not asked again at once").toHaveLength(1);
    expect(state.announced).toBe(0);
    // Later, a new loss asks again.
    state.now += ASK_AGAIN_MS;
    parts.lost();
    expect(questions).toHaveLength(2);
    await answer(true);
    expect(state.announced).toBe(1);
  });

  it("lost offline: asks nothing then, and once when the connection is back", async () => {
    const { state, questions, parts, answer } = setUp({ online: false });
    parts.lost();
    parts.lost();
    expect(questions).toHaveLength(0);
    state.online = true;
    parts.backOnline();
    expect(questions).toHaveLength(1);
    await answer(true);
    expect(state.announced, "a deploy meanwhile still shows").toBe(1);
    parts.backOnline();
    expect(questions, "answered: nothing more to ask").toHaveLength(1);
  });

  it("a question that got no answer is put again when the connection is back", async () => {
    const { questions, parts, answer } = setUp();
    parts.lost();
    await answer(null);
    parts.backOnline();
    expect(questions).toHaveLength(2);
  });

  it("the connection coming back asks nothing when no part was lost", () => {
    const { questions, parts } = setUp();
    parts.backOnline();
    expect(questions).toHaveLength(0);
  });
});
