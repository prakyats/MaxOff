import { describe, expect, it } from "vitest";

import {
  assigneeLabel,
  clientAssignees,
  clientLifecycleActions,
  matchesAdmin,
  NO_ADMIN,
  orderClients,
  sortClients,
  sortClientsByDue,
  otherClientsWithWorkLine,
} from "../domain/clients";
import {
  archiveContactSchema,
  createClientSchema,
  parseBrandColors,
  parseBrandFonts,
  updateBrandSchema,
  updateClientSchema,
} from "../domain/schemas";

const uuid = "00000000-0000-4000-8000-000000000001";

describe("createClientSchema (kickoff 3 rules, mirrored from the table checks)", () => {
  it("needs a name and turns blanks into null", () => {
    const parsed = createClientSchema.parse({
      name: "  Sharma Weddings ",
      legalName: "",
      gstin: "",
      website: "",
      adminId: "",
    });
    expect(parsed.name).toBe("Sharma Weddings");
    expect(parsed.legalName).toBeNull();
    expect(parsed.gstin).toBeNull();
    expect(parsed.website).toBeNull();
    expect(parsed.adminId).toBeNull();
    expect(parsed.customFields).toEqual({});
    expect(createClientSchema.safeParse({ name: "   " }).success).toBe(false);
  });

  it("checks the GSTIN format only when one is given, and upper-cases it", () => {
    expect(createClientSchema.parse({ name: "A", gstin: "27aapfu0939f1zv" }).gstin).toBe(
      "27AAPFU0939F1ZV",
    );
    const bad = createClientSchema.safeParse({ name: "A", gstin: "12345" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]?.path).toEqual(["gstin"]);
  });

  it("accepts https links only", () => {
    expect(
      createClientSchema.parse({ name: "A", website: "https://x.example", driveUrl: "https://d/1" })
        .driveUrl,
    ).toBe("https://d/1");
    for (const value of ["http://x.example", "x.example", "https://with space"]) {
      expect(createClientSchema.safeParse({ name: "A", website: value }).success).toBe(false);
      expect(createClientSchema.safeParse({ name: "A", driveUrl: value }).success).toBe(false);
    }
  });

  it("validates email and phone loosely, as the table does", () => {
    expect(createClientSchema.parse({ name: "A", email: "Hi@Example.com" }).email).toBe(
      "hi@example.com",
    );
    expect(createClientSchema.safeParse({ name: "A", email: "nope" }).success).toBe(false);
    expect(createClientSchema.safeParse({ name: "A", phone: "12" }).success).toBe(false);
    expect(createClientSchema.parse({ name: "A", phone: "98450 12345" }).phone).toBe("98450 12345");
  });

  it("the update schema needs the client id", () => {
    expect(updateClientSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(updateClientSchema.safeParse({ clientId: uuid, name: "A" }).success).toBe(true);
  });
});

describe("contacts and brand", () => {
  it("archiving takes an optional next primary", () => {
    expect(
      archiveContactSchema.parse({ contactId: uuid, nextPrimaryId: "" }).nextPrimaryId,
    ).toBeNull();
    expect(archiveContactSchema.parse({ contactId: uuid, nextPrimaryId: uuid }).nextPrimaryId).toBe(
      uuid,
    );
  });

  it("brand colours are named hex values, upper-cased; fonts are families with a usage", () => {
    const parsed = updateBrandSchema.parse({
      clientId: uuid,
      colors: [{ name: "Rose", hex: "#e11d48" }],
      fonts: [{ family: "Inter", usage: "" }],
      toneOfVoice: "",
      brandNotes: "Warm",
    });
    expect(parsed.colors).toEqual([{ name: "Rose", hex: "#E11D48" }]);
    expect(parsed.fonts).toEqual([{ family: "Inter", usage: null }]);
    expect(parsed.toneOfVoice).toBeNull();
    expect(
      updateBrandSchema.safeParse({
        clientId: uuid,
        colors: [{ name: "Rose", hex: "red" }],
        fonts: [],
      }).success,
    ).toBe(false);
  });

  it("reads what the database holds, and an unexpected shape as empty", () => {
    expect(parseBrandColors([{ name: "Rose", hex: "#E11D48" }])).toEqual([
      { name: "Rose", hex: "#E11D48" },
    ]);
    expect(parseBrandColors("nope")).toEqual([]);
    expect(parseBrandFonts(null)).toEqual([]);
  });
});

describe("clientLifecycleActions (WORKFLOWS §4)", () => {
  it("offers only the moves a state allows", () => {
    expect(clientLifecycleActions("draft")).toEqual(["activate"]);
    expect(clientLifecycleActions("active")).toEqual(["pause", "close"]);
    expect(clientLifecycleActions("paused")).toEqual(["activate", "close"]);
    expect(clientLifecycleActions("inactive")).toEqual(["reactivate"]);
  });
});

describe("sortClients", () => {
  it("sorts by name, ignoring case", () => {
    expect(
      sortClients([{ name: "zeta" }, { name: "Alpha" }, { name: "beta" }]).map((c) => c.name),
    ).toEqual(["Alpha", "beta", "zeta"]);
  });
});

describe("sortClientsByDue (the calm Clients: what is late first)", () => {
  it("puts the most late first, then the nearest date, then the ones with nothing dated, by name", () => {
    const clients = ["Zinnia", "Alder", "Birch", "Cedar", "Dogwood", "Elm"].map((name) => ({
      id: name.toLowerCase(),
      name,
    }));
    const due = {
      zinnia: { late: 3, nextDate: "2026-12-30" },
      birch: { late: 1, nextDate: null },
      cedar: { late: 0, nextDate: "2026-12-26" },
      dogwood: { late: 0, nextDate: "2026-12-24" },
    };
    expect(sortClientsByDue(clients, due).map((client) => client.name)).toEqual([
      "Zinnia",
      "Birch",
      "Dogwood",
      "Cedar",
      "Alder",
      "Elm",
    ]);
    // A copy: the caller's own order stays.
    expect(clients[0]?.name).toBe("Zinnia");
    expect(clients[1]?.name).toBe("Alder");
  });
});

describe("orderClients (what the list's columns could order by)", () => {
  const clients = [
    { id: "a", name: "alder", state: "active" as const, admin: "Vikram" },
    { id: "b", name: "Birch", state: "draft" as const, admin: null },
    { id: "c", name: "Cedar", state: "active" as const, admin: "Asha" },
    { id: "d", name: "Dogwood", state: "paused" as const, admin: "asha" },
  ];
  const facts = {
    due: { c: { late: 2, nextDate: null }, a: { late: 0, nextDate: "2026-12-24" } },
    openWork: { a: 7, c: 2, d: 2 },
    adminOf: (client: (typeof clients)[number]) => client.admin,
  };
  const order = (by: "due" | "name" | "state" | "admin" | "work", reversed = false) =>
    orderClients(clients, { by, reversed }, facts)
      .map((client) => client.id)
      .join("");

  it("opens on what is late, and a second tap turns any order round", () => {
    expect(order("due")).toBe("cabd");
    expect(order("due", true)).toBe("dbac");
    expect(order("name")).toBe("abcd");
    expect(order("name", true)).toBe("dcba");
  });

  it("orders by state, by who runs it (nobody last) and by the most open work, late first within", () => {
    expect(order("state")).toBe("bcad");
    expect(order("admin")).toBe("cdab");
    expect(order("work")).toBe("acdb");
  });
});

describe("updateClientSchema is a patch (3.4 review)", () => {
  it("takes one record's fields alone, and still refuses a blank name when one is sent", () => {
    const parsed = updateClientSchema.parse({ clientId: uuid, notes: "Pays late" });
    expect(parsed.notes).toBe("Pays late");
    expect(parsed.customFields).toBeUndefined();
    expect(updateClientSchema.safeParse({ clientId: uuid, name: " " }).success).toBe(false);
  });
});

describe("who may run a client (v3.0.1, owner 2026-11-30)", () => {
  const member = (id: string, fullName: string, role: string, status = "active") => ({
    id,
    fullName,
    role,
    status,
  });
  const members = [
    member("r", "Ravi", "admin"),
    member("c", "Meera", "staff"),
    member("o", "Prishit", "owner"),
    member("a", "Asha", "admin"),
    member("g", "Gone", "admin", "deactivated"),
  ];

  it("offers the Owner first, then the active Admins by name; never Crew or a deactivated Admin", () => {
    expect(clientAssignees(members)).toEqual([
      { id: "o", name: "Prishit", owner: true },
      { id: "a", name: "Asha" },
      { id: "r", name: "Ravi" },
    ]);
  });

  it("leaves out the departing Admin of a hand-over", () => {
    expect(clientAssignees(members, "r").map((person) => person.id)).toEqual(["o", "a"]);
  });

  it('labels the Owner "Name (Owner)" and an Admin by name', () => {
    expect(assigneeLabel({ name: "Prishit", owner: true })).toBe("Prishit (Owner)");
    expect(assigneeLabel({ name: "Ravi" })).toBe("Ravi");
  });

  it("filters the Owner's own clients as one choice, Yours: no Admin or run by him", () => {
    expect(matchesAdmin({ adminId: null }, NO_ADMIN, "o")).toBe(true);
    expect(matchesAdmin({ adminId: "o" }, NO_ADMIN, "o")).toBe(true);
    expect(matchesAdmin({ adminId: "r" }, NO_ADMIN, "o")).toBe(false);
    expect(matchesAdmin({ adminId: "r" }, "r", "o")).toBe(true);
  });
});

describe("otherClientsWithWorkLine (v4.7.2: the clients the State filter hides that still have work)", () => {
  const clients = [
    { id: "a", state: "active" as const },
    { id: "d1", state: "draft" as const },
    { id: "d2", state: "draft" as const },
    { id: "p", state: "paused" as const },
    { id: "i", state: "inactive" as const },
  ];
  const open: Record<string, number> = { a: 3, d1: 11, d2: 0, p: 2 };

  it("names them by state, in the states' order, under Active", () => {
    expect(otherClientsWithWorkLine(clients, "active", (id) => open[id] ?? 0)).toBe(
      "+2 other clients with open work (1 Draft, 1 Paused)",
    );
  });

  it("one client reads in the singular", () => {
    expect(otherClientsWithWorkLine(clients, "draft", (id) => open[id] ?? 0)).toBe(
      "+2 other clients with open work (1 Active, 1 Paused)",
    );
    expect(otherClientsWithWorkLine(clients.slice(0, 2), "active", (id) => open[id] ?? 0)).toBe(
      "+1 other client with open work (1 Draft)",
    );
  });

  it("says nothing on All states, or when every hidden client has no open work", () => {
    expect(otherClientsWithWorkLine(clients, "all", (id) => open[id] ?? 0)).toBeNull();
    expect(otherClientsWithWorkLine(clients, "active", () => 0)).toBeNull();
  });
});
