import { beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { data: unknown; error: unknown };

const fake = vi.hoisted(() => ({
  inserted: [] as { table: string; values: Record<string, unknown> }[],
  insert: { data: null, error: null } as Answer,
  first: { data: null, error: null } as Answer,
  asked: [] as [string, unknown][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/activity/server", () => ({ listActivity: vi.fn() }));
vi.mock("@/core/db/server", () => ({
  createServerSupabase: async () => ({
    from: (table: string) => ({
      insert: (values: Record<string, unknown>) => {
        fake.inserted.push({ table, values });
        return { select: () => ({ single: async () => fake.insert }) };
      },
      select: () => {
        const read = {
          eq: (column: string, value: unknown) => {
            fake.asked.push([column, value]);
            return read;
          },
          maybeSingle: async () => fake.first,
        };
        return read;
      },
    }),
  }),
}));

import { SAVED_BEFORE_MESSAGE } from "@/core/lib/request-key";

import { createClient, createContact } from "../data/clients";

const KEY = "30000000-0000-4000-8000-000000000001";
const CLIENT = "0b7c2a52-3f1e-4c3a-9d1e-2f6a8b9c0d11";
const REFUSED = { data: null, error: { code: "23505", message: "duplicate key value" } };

const client = {
  name: "Cafe Roast",
  legal_name: null,
  gstin: null,
  address: null,
  city: null,
  phone: null,
  email: null,
  website: null,
  drive_url: null,
  requirements: null,
  notes: null,
  custom_fields: { tier: "gold", since: 2024 },
  admin_id: null,
};
const contact = {
  name: "Neel",
  designation: null,
  email: null,
  phone: "9800000000",
  custom_fields: {},
};

/** The row as the database gives it back: its own columns too, the object's keys in its order. */
const savedClient = { ...client, id: "client-1", custom_fields: { since: 2024, tier: "gold" } };
const savedContact = { ...contact, id: "contact-1", client_id: CLIENT };

/** v7.0 unit 2: the Owner's New client and Add contact are plain inserts with a unique key. */
describe("a create sent again after a lost reply", () => {
  beforeEach(() => {
    fake.inserted.length = 0;
    fake.asked.length = 0;
    fake.insert = REFUSED;
    fake.first = { data: null, error: null };
  });

  it("sends the form's key with the row", async () => {
    fake.insert = { data: savedClient, error: null };
    await createClient(client, KEY);
    expect(fake.inserted).toEqual([{ table: "clients", values: { ...client, request_key: KEY } }]);
  });

  it("is answered with the first client, and the first contact", async () => {
    fake.first = { data: savedClient, error: null };
    expect((await createClient(client, KEY)).id).toBe("client-1");
    fake.first = { data: savedContact, error: null };
    expect((await createContact(CLIENT, contact, KEY)).id).toBe("contact-1");
    expect(fake.asked).toEqual([
      ["request_key", KEY],
      ["client_id", CLIENT],
      ["request_key", KEY],
    ]);
  });

  it("is refused when the form was changed since: never answered as if that had been saved", async () => {
    fake.first = { data: savedClient, error: null };
    await expect(createClient({ ...client, name: "Cafe Roast Two" }, KEY)).rejects.toMatchObject({
      code: "CONFLICT",
      message: SAVED_BEFORE_MESSAGE,
    });
    fake.first = { data: savedContact, error: null };
    await expect(
      createContact(CLIENT, { ...contact, phone: "9811111111" }, KEY),
    ).rejects.toMatchObject({ code: "CONFLICT", message: SAVED_BEFORE_MESSAGE });
  });

  it("keeps another refusal as it is: a name already taken, or no key sent", async () => {
    await expect(createClient(client, KEY)).rejects.toBe(REFUSED.error);
    fake.first = { data: savedClient, error: null };
    await expect(createClient(client)).rejects.toBe(REFUSED.error);
  });
});
