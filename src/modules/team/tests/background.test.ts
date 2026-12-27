import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as Clients from "@/modules/clients";

const {
  assertPermission,
  listMembers,
  listCurrentCoordinators,
  listClientsRunBy,
  countOpen,
  rpcLeaving,
} = vi.hoisted(() => ({
  assertPermission: vi.fn(),
  listMembers: vi.fn(),
  listCurrentCoordinators: vi.fn(),
  listClientsRunBy: vi.fn(),
  countOpen: vi.fn(),
  rpcLeaving: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/permissions/server", () => ({ assertPermission }));
// The pure helpers are the real ones (who may run a client, v3.0.1); only the read is mocked.
vi.mock("@/modules/clients", async () => {
  const actual = await vi.importActual<typeof Clients>("@/modules/clients");
  return {
    listClientsRunBy,
    CLIENT_STATE_LABELS: actual.CLIENT_STATE_LABELS,
    clientAssignees: actual.clientAssignees,
    assigneeLabel: actual.assigneeLabel,
  };
});
vi.mock("@/modules/tasks", () => ({ countOpenAssignments: countOpen }));
vi.mock("../data/members", () => ({ listMembers, listCurrentCoordinators, rpcLeaving }));

import {
  readClientHandover,
  readCoordinatorChoices,
  readFreelancerHandover,
  readLeaving,
  readOpenTaskCount,
} from "../actions/background";

const ID = {
  owner: "00000000-0000-4000-8000-000000000009",
  admin: "00000000-0000-4000-8000-000000000001",
  other: "00000000-0000-4000-8000-000000000002",
  staff: "00000000-0000-4000-8000-000000000003",
  free: "00000000-0000-4000-8000-000000000004",
};

function member(id: string, fullName: string, role: string, engagement = "permanent") {
  return { id, fullName, role, status: "active", engagement };
}

/**
 * The Owner's dialogs' reads (ARCHITECTURE §4.4: background calls behind `/api/team/*`), with the
 * checks of the server actions they replaced: zod, then `team.manage`, then the reads.
 */
describe("team background reads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listMembers.mockResolvedValue([
      member(ID.owner, "Prishit", "owner"),
      member(ID.admin, "Ravi", "admin"),
      member(ID.other, "Asha", "admin"),
      member(ID.staff, "Meera", "staff"),
      member(ID.free, "Kiran", "staff", "freelancer"),
    ]);
    listCurrentCoordinators.mockResolvedValue({ [ID.free]: ID.staff });
    listClientsRunBy.mockResolvedValue([
      { id: "c1", name: "Studio", state: "active" },
      { id: "c2", name: "Kite", state: "paused" },
    ]);
    countOpen.mockResolvedValue(3);
  });

  it("the client handover: the Admin's clients, the Owner, then every other active Admin", async () => {
    expect(await readClientHandover({ memberId: ID.admin })).toEqual({
      clients: [
        { id: "c1", name: "Studio", state: null },
        { id: "c2", name: "Kite", state: "Paused" },
      ],
      admins: [
        { id: ID.owner, name: "Prishit (Owner)" },
        { id: ID.other, name: "Asha" },
      ],
    });
    expect(assertPermission).toHaveBeenCalledWith("team.manage");
    expect(listClientsRunBy).toHaveBeenCalledWith(ID.admin);
  });

  it("the coordinator choices: the current one and everyone else who may coordinate", async () => {
    expect(await readCoordinatorChoices({ memberId: ID.free })).toEqual({
      current: { id: ID.staff, name: "Meera" },
      options: [
        { id: ID.other, name: "Asha" },
        { id: ID.admin, name: "Ravi" },
      ],
    });
    expect(assertPermission).toHaveBeenCalledWith("team.manage");
  });

  it("the freelancer handover: who the person coordinates and who may take them", async () => {
    expect(await readFreelancerHandover({ memberId: ID.staff })).toEqual({
      freelancers: [{ id: ID.free, name: "Kiran" }],
      coordinators: [
        { id: ID.other, name: "Asha" },
        { id: ID.admin, name: "Ravi" },
      ],
    });
  });

  it("what somebody who leaves has open: one read, for the Owner", async () => {
    rpcLeaving.mockResolvedValue({ tasks: [] });
    expect(await readLeaving({ memberId: ID.staff })).toEqual({ tasks: [] });
    expect(assertPermission).toHaveBeenCalledWith("team.manage");
    expect(rpcLeaving).toHaveBeenCalledWith(ID.staff);
  });

  it("the open task count", async () => {
    expect(await readOpenTaskCount({ memberId: ID.free })).toEqual({ openTasks: 3 });
    expect(countOpen).toHaveBeenCalledWith(ID.free);
  });

  it("every read refuses a member that is not an id before the permission or any read", async () => {
    for (const read of [
      readClientHandover,
      readCoordinatorChoices,
      readFreelancerHandover,
      readLeaving,
      readOpenTaskCount,
    ]) {
      await expect(read({ memberId: "x" })).rejects.toMatchObject({ name: "ZodError" });
      await expect(read({ memberId: null })).rejects.toMatchObject({ name: "ZodError" });
    }
    expect(assertPermission).not.toHaveBeenCalled();
    expect(listMembers).not.toHaveBeenCalled();
    expect(countOpen).not.toHaveBeenCalled();
  });

  it("a refused permission stops every read", async () => {
    assertPermission.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(readClientHandover({ memberId: ID.admin })).rejects.toThrow();
    await expect(readOpenTaskCount({ memberId: ID.free })).rejects.toThrow();
    expect(listClientsRunBy).not.toHaveBeenCalled();
    expect(countOpen).not.toHaveBeenCalled();
  });
});
