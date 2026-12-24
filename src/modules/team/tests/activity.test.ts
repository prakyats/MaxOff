import { describe, expect, it } from "vitest";

import type { ActivityEntry } from "@/core/activity";

import { describeMemberActivity } from "../domain/activity";

const entry = (over: Partial<ActivityEntry>): ActivityEntry => ({
  id: 1,
  actorId: "owner",
  onBehalfOfId: null,
  entity: "members",
  entityId: "m",
  action: "update",
  old: {},
  new: {},
  meta: {},
  at: "2026-10-21T09:00:00Z",
  ...over,
});
const names = { owner: "Prishit" };
const text = (over: Partial<ActivityEntry>) => describeMemberActivity(entry(over), names)?.text;

describe("describeMemberActivity (PP-person-1)", () => {
  it("says the lifecycle in words", () => {
    expect(text({ action: "invited" })).toBe("invited them");
    expect(text({ action: "deactivated", new: { status: "deactivated" } })).toBe(
      "deactivated them",
    );
    expect(text({ action: "reactivated" })).toBe("reactivated them");
    expect(text({ action: "freelancer_added" })).toBe("added them as a freelancer");
  });
  it("says what happened to two-step sign-in, once (v7.5)", () => {
    expect(text({ action: "second_step_on", actorId: "m" })).toBe("turned two-step sign-in on");
    expect(text({ action: "second_step_off", actorId: "m" })).toBe("turned two-step sign-in off");
    // An Admin made Crew: the Owner's doing, on their row.
    expect(text({ action: "second_step_off" })).toBe("turned their two-step sign-in off");
    // Off for everybody already: what went is the app they had kept.
    const kept = { old: { second_step_since: null }, action: "second_step_off" };
    expect(text(kept)).toBe("removed their code for two-step sign-in");
    expect(text({ ...kept, actorId: "m" })).toBe("removed their code for two-step sign-in");
    expect(text({ action: "second_step_reset" })).toBe("reset their two-step sign-in");
    expect(text({ action: "second_step_recovered", actorId: null })).toBe(
      "turned two-step sign-in off, for a lost phone",
    );
    // The Owner's switch also lands on the row of every Admin who chose it: nothing a reader of theirs needs.
    expect(text({ new: { second_step_since: "x" } })).toBeUndefined();
  });
  it("names what an edit changed, and a new role", () => {
    expect(text({ new: { role: "admin" } })).toBe("changed the role to Admin");
    expect(text({ new: { full_name: "A", phone: "1", job_title_id: "x" } })).toBe(
      "changed the name, the phone number and the job title",
    );
  });
  it("names the actor, or MaxOff for the system", () => {
    expect(describeMemberActivity(entry({ action: "invited" }), names)?.actor).toBe("Prishit");
    expect(describeMemberActivity(entry({ action: "invited", actorId: null }), names)?.actor).toBe(
      "MaxOff",
    );
  });
  it("says You for the reader's own changes (v1.8 pull-in item 5)", () => {
    expect(describeMemberActivity(entry({ action: "invited" }), names, "owner")?.actor).toBe("You");
    expect(
      describeMemberActivity(entry({ action: "invited", actorId: "admin" }), names, "owner")?.actor,
    ).toBe("Someone");
    expect(
      describeMemberActivity(entry({ action: "invited", actorId: null }), names, "owner")?.actor,
    ).toBe("MaxOff");
  });
  it("drops what a reader does not need", () => {
    expect(text({ new: { last_seen_at: "x" } })).toBeUndefined();
    expect(text({ action: "delete" })).toBeUndefined();
  });
});
