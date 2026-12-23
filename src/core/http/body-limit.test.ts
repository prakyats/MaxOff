import { describe, expect, it } from "vitest";

import { BODY_MAX_BYTES, withinBodyLimit } from "./body-limit";

const URL_ = "https://maxoff-staging.pixoraclips.workers.dev/today";

/** A POST whose body comes in parts and states no length. */
function unstated(parts: readonly Uint8Array[], seen: { cancelled?: boolean } = {}): Request {
  let next = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const part = parts[next++];
      if (part) controller.enqueue(part);
      else controller.close();
    },
    cancel() {
      seen.cancelled = true;
    },
  });
  return new Request(URL_, {
    method: "POST",
    headers: { "next-action": "abc" },
    body,
    duplex: "half",
  } as RequestInit);
}

const stated = (length: string) =>
  new Request(URL_, { method: "POST", headers: { "content-length": length }, body: "x" });

describe("withinBodyLimit (v7.5, the Worker's entry)", () => {
  it("lets a request without a body by, untouched", async () => {
    const get = new Request(URL_);
    expect(await withinBodyLimit(get)).toBe(get);
    const post = new Request(URL_, { method: "POST" });
    expect(await withinBodyLimit(post)).toBe(post);
  });

  it("lets a GET by as it came, whatever it carries", async () => {
    for (const method of ["GET", "HEAD"]) {
      // The runtime allows it (a chunked GET from a proxy); this `Request` does not make one.
      const odd = Object.defineProperties(new Request(URL_, { method }), {
        body: { value: new ReadableStream() },
      });
      expect(await withinBodyLimit(odd), method).toBe(odd);
    }
  });

  it("goes by the stated length, without reading the body", async () => {
    const fits = stated(String(BODY_MAX_BYTES));
    expect(await withinBodyLimit(fits)).toBe(fits);
    expect(fits.bodyUsed).toBe(false);
    for (const length of [String(BODY_MAX_BYTES + 1), "99999999999", "-1", "1e3", ""]) {
      const long = stated(length);
      expect(await withinBodyLimit(long), length).toBeNull();
      expect(long.bodyUsed).toBe(false);
    }
  });

  it("counts a body that states none, and hands it on whole", async () => {
    const half = new Uint8Array(BODY_MAX_BYTES / 2).fill(7);
    const request = await withinBodyLimit(unstated([half, new Uint8Array(0), half]));
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("next-action")).toBe("abc");
    const body = new Uint8Array(await request!.arrayBuffer());
    expect(body.byteLength).toBe(BODY_MAX_BYTES);
    expect(body.every((byte) => byte === 7)).toBe(true);
  });

  it("stops at the first byte past the limit", async () => {
    const seen: { cancelled?: boolean } = {};
    const half = new Uint8Array(BODY_MAX_BYTES / 2);
    expect(await withinBodyLimit(unstated([half, half, new Uint8Array(1), half], seen))).toBeNull();
    expect(seen.cancelled).toBe(true);
  });
});
