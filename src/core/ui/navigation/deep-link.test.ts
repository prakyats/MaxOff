import { describe, expect, it } from "vitest";

import {
  APPROVALS_IN_FULL,
  isInAppPath,
  isNotificationId,
  landingOf,
  openNotificationUrl,
  openUrl,
  parentOf,
} from "./deep-link";

describe("deep-link entry", () => {
  it("accepts only in-app paths", () => {
    expect(isInAppPath("/tasks/abc")).toBe(true);
    expect(isInAppPath("/notifications")).toBe(true);
    expect(isInAppPath("/tasks/abc?view=chat#c")).toBe(true);
    expect(isInAppPath("//evil.example/x")).toBe(false);
    expect(isInAppPath("https://evil.example/x")).toBe(false);
    expect(isInAppPath("/api/cron/push-dispatch")).toBe(false);
    expect(isInAppPath("/open")).toBe(false);
    expect(isInAppPath("/open?to=/tasks")).toBe(false);
    expect(isInAppPath("tasks")).toBe(false);
    expect(isInAppPath("/tasks/a b")).toBe(false);
  });

  it("finds the parent list, and the home for a top-level screen", () => {
    expect(parentOf("/tasks/abc", "/my-day")).toBe("/tasks");
    expect(parentOf("/tasks/abc?view=chat", "/my-day")).toBe("/tasks");
    expect(parentOf("/people/p1", "/today")).toBe("/people");
    expect(parentOf("/leave/attendance", "/my-day")).toBe("/leave");
    // Extra work & expenses opens from Me (5B decision 3), whatever the view.
    expect(parentOf("/leave/expenses", "/my-day")).toBe("/me");
    expect(parentOf("/leave/extra-work", "/today")).toBe("/me");
    expect(parentOf("/leave/expenses?x=1", "/my-day")).toBe("/me");
    expect(parentOf("/settings/templates/t1", "/today")).toBe("/settings/templates");
    expect(parentOf("/approvals", "/today")).toBe("/today");
    expect(parentOf("/notifications", "/my-day")).toBe("/my-day");
    expect(parentOf("/", "/today")).toBe("/today");
  });

  it("lands an alert on Approvals with nothing folded, and every other link as it is", () => {
    // A push, the morning message, an email and the bell all say "/approvals"; the task reminder "#tasks".
    expect(landingOf("/approvals")).toBe("/approvals?all=all");
    expect(landingOf("/approvals#tasks")).toBe("/approvals?all=all#tasks");
    expect(parentOf(APPROVALS_IN_FULL, "/today")).toBe("/today");
    for (const link of [
      "/approvals#early-leave",
      "/approvals?all=attendance",
      "/approvals-old",
      "/tasks/abc?view=chat",
      "/leave/attendance",
      "/today",
    ]) {
      expect(landingOf(link)).toBe(link);
    }
  });

  it("builds the entry URL", () => {
    expect(openUrl("/tasks/abc?view=chat")).toBe("/open?to=%2Ftasks%2Fabc%3Fview%3Dchat");
  });

  it("opens a notification by its id, and accepts only a uuid as one", () => {
    const id = "6f1c2a4e-1b2c-4d3e-8f90-0a1b2c3d4e5f";
    expect(openNotificationUrl(id)).toBe(`/open?n=${id}`);
    expect(openNotificationUrl(id, false)).toBe(`/open?n=${id}`);
    expect(openNotificationUrl(id, true)).toBe(`/open?n=${id}&run=1`);
    expect(isNotificationId(id)).toBe(true);
    expect(isNotificationId("6f1c2a4e")).toBe(false);
    expect(isNotificationId(`${id}x`)).toBe(false);
    expect(isNotificationId(["a"])).toBe(false);
    expect(isNotificationId(undefined)).toBe(false);
  });
});
