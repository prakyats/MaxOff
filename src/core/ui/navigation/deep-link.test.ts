import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const APP = fileURLToPath(new URL("../../../../src/app/(main)/(app)", import.meta.url));

/** Every screen of the app as an address ("/clients/x/projects/x"), with its page's source. */
function screens(dir = APP, address = ""): Map<string, string> {
  const found = new Map<string, string>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const segment = entry.name.startsWith("(") ? "" : `/${entry.name.replace(/^\[.+\]$/, "x")}`;
      for (const [at, source] of screens(path.join(dir, entry.name), address + segment))
        found.set(at, source);
    } else if (entry.name === "page.tsx") {
      found.set(address, readFileSync(path.join(dir, entry.name), "utf8"));
    }
  }
  return found;
}
/** A page that draws nothing and only sends the person on. */
const onlyRedirects = (source: string) => /\bredirect\(/.test(source) && !/return \(/.test(source);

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

  it("a client's project sits on the client and a contact on its About, whatever the address adds", () => {
    expect(parentOf("/clients/c1/projects/p1", "/today")).toBe("/clients/c1");
    expect(parentOf("/clients/c1/projects/p1?cycle=y&item=i", "/today")).toBe("/clients/c1");
    expect(parentOf("/clients/c1/projects/p1?cycle=y#project-billing", "/today")).toBe(
      "/clients/c1",
    );
    expect(parentOf("/clients/c1/contacts/k1", "/today")).toBe("/clients/c1/about");
    expect(parentOf("/clients/c1", "/today")).toBe("/clients");
    expect(parentOf("/clients/items?filter=overdue", "/today")).toBe("/clients");
    expect(parentOf("/reports/close/2026-11", "/today")).toBe("/reports/revenue");
  });

  // A parent that only redirects moves again once it is laid down, and overtakes the record on top.
  it("every screen's parent is a screen of its own, never one that only redirects", () => {
    const all = screens();
    expect(all.size).toBeGreaterThan(40);
    const wrong = [...all.keys()].filter((address) => {
      const parent = all.get(parentOf(address, "/today"));
      return parent === undefined || onlyRedirects(parent);
    });
    expect(wrong).toEqual([]);
  });

  it("lands an alert on Approvals with nothing folded, and every other link as it is", () => {
    // A push, the morning message, an email and the bell all say "/approvals"; the task reminder "#tasks".
    expect(landingOf("/approvals")).toBe("/approvals?all=all");
    expect(landingOf("/approvals#tasks")).toBe("/approvals?all=all#tasks");
    expect(parentOf(APPROVALS_IN_FULL, "/today")).toBe("/today");
    expect(landingOf("/approvals#early-leave")).toBe("/approvals?all=all#early-leave");
    for (const link of [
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
