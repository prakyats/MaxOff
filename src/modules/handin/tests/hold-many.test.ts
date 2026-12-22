import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createUploadEngine } from "@/core/upload/engine";
import type { UploadItem } from "@/core/upload/types";

import { createHold, type Hold, type HoldReason } from "../components/hold";

/**
 * Many photos chosen together while Google takes no more: every one of them is in Drive once it is
 * over. The real engine and hold, wired as the hand-in's adder wires them, against the server's own
 * rule (`handin_file_start`): a file it knows starts again, and a new one is refused while six of the
 * person's files are on their way.
 */
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const PHOTOS = Array.from({ length: 20 }, (_, index) => `photo-${index + 1}.jpg`);
const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** `refuses` says whether Google turns this start away, and why. */
function handIn(refuses: (name: string) => HoldReason | null) {
  const onServer = new Map<string, "uploading" | "done">();
  const refused: string[] = [];
  const hold: Hold<UploadItem> = createHold<UploadItem>({
    release: (items) => engine.add(items),
    onChange: () => undefined,
    known: (key) => onServer.has(key),
  });
  const waits = (item: UploadItem, why: HoldReason) => {
    hold.add(item.key, item, why);
    return { refused: "limit" as const };
  };
  const engine = createUploadEngine({
    fetchImpl: (async (url: string | URL | Request) => {
      await after(2_000);
      return Response.json({ id: String(url), md5Checksum: "0".repeat(32) });
    }) as typeof fetch,
    openSession: async (item) => {
      const held = hold.reason();
      if (held) return waits(item, held);
      // Answers come back one after the other, as they do on a network.
      await after(100 + 10 * PHOTOS.indexOf(item.key));
      if (!onServer.has(item.key)) {
        const onTheirWay = [...onServer.values()].filter((state) => state === "uploading");
        if (onTheirWay.length >= 6) {
          refused.push(item.key);
          return { refused: "limit" };
        }
        onServer.set(item.key, "uploading");
      }
      const why = refuses(item.key);
      if (why) return waits(item, why);
      hold.accepted();
      return { sessionUrl: `https://google/${item.key}`, fileId: item.key, resumed: false };
    },
    report: async (event) => {
      if (event.kind === "done") onServer.set(event.fileId, "done");
    },
    onChange: () => undefined,
  });
  engine.add(
    PHOTOS.map((name) => ({ key: name, file: new File(["photo"], name), relativePath: "" })),
  );
  const inDrive = () => [...onServer.values()].filter((state) => state === "done").length;
  return { inDrive, refused };
}

describe("20 photos chosen together", () => {
  it("Google's daily limit is reached: all of them carry on when it is over", async () => {
    let limit: HoldReason | null = "daily_limit";
    const { inDrive, refused } = handIn(() => limit);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(inDrive()).toBe(0);
    limit = null;
    await vi.advanceTimersByTimeAsync(15 * 60_000 + 120_000);
    expect(refused, "told to try again").toEqual([]);
    expect(inDrive()).toBe(20);
  });

  it("Google is busy for three of the first six: all of them still go in", async () => {
    const busy = new Set(["photo-2.jpg", "photo-4.jpg", "photo-6.jpg"]);
    const { inDrive, refused } = handIn((name) => (busy.delete(name) ? "busy" : null));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(refused, "told to try again").toEqual([]);
    expect(inDrive()).toBe(20);
  });
});
