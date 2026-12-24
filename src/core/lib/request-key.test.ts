import { describe, expect, it } from "vitest";

import { requestKeySchema, sameDetails } from "./request-key";

describe("requestKeySchema", () => {
  it("is optional, and a uuid when sent", () => {
    expect(requestKeySchema.parse(undefined)).toBeUndefined();
    expect(requestKeySchema.safeParse("30000000-0000-4000-8000-000000000001").success).toBe(true);
    expect(requestKeySchema.safeParse("again").success).toBe(false);
  });
});

describe("sameDetails", () => {
  const saved = {
    id: "1",
    name: "Neel",
    phone: null,
    custom_fields: { b: [1, 2], a: { y: 1, x: 2 } },
  };

  it("is the same create when everything sent is what was saved", () => {
    expect(
      sameDetails(saved, {
        name: "Neel",
        phone: "",
        email: undefined,
        custom_fields: { a: { x: 2, y: 1 }, b: [1, 2] },
      }),
    ).toBe(true);
  });

  it("is another when anything sent differs", () => {
    expect(sameDetails(saved, { name: "Neela" })).toBe(false);
    expect(sameDetails(saved, { name: "Neel", phone: "98" })).toBe(false);
    expect(sameDetails(saved, { custom_fields: { a: { x: 2, y: 1 }, b: [2, 1] } })).toBe(false);
  });
});
