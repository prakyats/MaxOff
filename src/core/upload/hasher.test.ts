import { afterEach, describe, expect, it, vi } from "vitest";

import { createFileHasher } from "./hasher";

const ABC = "900150983cd24fb0d6963f7d28e17f72";

/** A worker as the browser makes one; `dies`: its own code never loads, which it only says as an event. */
function workers(dies: boolean) {
  const made: { asked: number; ended: boolean }[] = [];
  vi.stubGlobal(
    "Worker",
    class {
      onmessage: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      state = { asked: 0, ended: false };
      constructor() {
        made.push(this.state);
        if (dies) setTimeout(() => this.onerror?.(new Event("error")), 5);
      }
      postMessage({ id }: { id: number }) {
        this.state.asked += 1;
        if (!dies) setTimeout(() => this.onmessage?.({ data: { id, md5: "from-the-worker" } }), 1);
      }
      terminate() {
        this.state.ended = true;
      }
    },
  );
  return made;
}
afterEach(() => vi.unstubAllGlobals());

describe("a file's checksum", () => {
  it("comes from a worker", async () => {
    workers(false);
    expect(await createFileHasher()(new Blob(["abc"]))).toBe("from-the-worker");
  });

  it("is read on the page when the worker's code doesn't load: for those waiting, and for the next", async () => {
    const made = workers(true);
    const hash = createFileHasher();
    const files = Array.from({ length: 7 }, () => hash(new Blob(["abc"])));
    expect(await Promise.all(files)).toEqual(Array(7).fill(ABC));
    expect(made.map((one) => one.ended)).toEqual([true, true]);
    const asked = made.reduce((sum, one) => sum + one.asked, 0);
    expect(await hash(new Blob(["abc"]))).toBe(ABC);
    expect(made.reduce((sum, one) => sum + one.asked, 0)).toBe(asked);
  });
});
