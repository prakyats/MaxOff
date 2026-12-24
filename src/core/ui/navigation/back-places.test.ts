import { describe, expect, it } from "vitest";

import { BackPlaces, KEPT_PLACES } from "./back-places";

describe("BackPlaces (where a push left each screen, §14.2 g)", () => {
  it("gives a place back once, in whole pixels", () => {
    const places = new BackPlaces();
    places.pushed("/tasks", 1636.4, "/tasks/1");
    expect(places.take("/tasks")).toBe(1636);
    expect(places.take("/tasks")).toBeUndefined();
  });

  it("keeps the newest place of an address", () => {
    const places = new BackPlaces();
    places.pushed("/tasks", 10, "/tasks/1");
    places.pushed("/tasks", 20, "/tasks/2");
    expect(places.take("/tasks")).toBe(20);
  });

  it("a screen pushed to starts afresh: its old place was for a back that will not come", () => {
    const places = new BackPlaces();
    places.pushed("/clients/1", 300, "/tasks");
    places.pushed("/tasks", 40, "/clients/1");
    expect(places.take("/clients/1")).toBeUndefined();
    expect(places.take("/tasks")).toBe(40);
  });

  it("drops the oldest past the limit", () => {
    const places = new BackPlaces();
    for (let i = 0; i <= KEPT_PLACES; i += 1) places.pushed(`/a${i}`, i + 1, "/b");
    expect(places.take("/a0")).toBeUndefined();
    expect(places.take("/a1")).toBe(2);
    expect(places.take(`/a${KEPT_PLACES}`)).toBe(KEPT_PLACES + 1);
  });

  it("never keeps a place above the top (an iPhone's bounce reports one)", () => {
    const places = new BackPlaces();
    places.pushed("/a", -40, "/b");
    expect(places.take("/a")).toBe(0);
  });
});
