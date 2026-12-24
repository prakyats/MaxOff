import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentMember: vi.fn(),
  assertPermission: vi.fn(),
  listStagePresets: vi.fn(),
  listProjectTemplates: vi.fn(),
  listDefinitions: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/auth/server", () => ({ getCurrentMember: mocks.getCurrentMember }));
vi.mock("@/core/observability/capture", () => ({
  captureException: () => "event-1",
  flushCaptured: async () => {},
}));
vi.mock("@/core/permissions/server", () => ({ assertPermission: mocks.assertPermission }));
vi.mock("@/core/custom-fields/server", () => ({ listDefinitions: mocks.listDefinitions }));
vi.mock("@/modules/settings", () => ({ listStagePresets: mocks.listStagePresets }));
vi.mock("@/modules/templates", () => ({ listProjectTemplates: mocks.listProjectTemplates }));

import { AppError } from "@/core/errors";

import { GET } from "./route";

const address = () => new Request("https://app.example/api/client-work/new-project");
const template = (id: string, archived: boolean) => ({
  id,
  name: `Template ${id}`,
  description: null,
  recurrence: "monthly",
  stages: ["Idea"],
  items: ["Reel 1"],
  stageGroups: undefined,
  deliverables: undefined,
  fieldDefaults: {},
  archived,
  createdBy: "someone",
});

/** What New project chooses from: read as the form opens, never with a client's page. */
describe("GET /api/client-work/new-project", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentMember.mockResolvedValue({ id: "admin" });
    mocks.assertPermission.mockResolvedValue({ id: "admin" });
    mocks.listStagePresets.mockResolvedValue([
      {
        id: "p1",
        name: "Post production",
        stages: ["Edit"],
        archived: false,
        createdBy: "someone",
      },
      { id: "p2", name: "Old", stages: [], archived: true, createdBy: "someone" },
    ]);
    mocks.listProjectTemplates.mockResolvedValue([template("t1", false), template("t2", true)]);
    mocks.listDefinitions.mockResolvedValue([
      { id: "f1", archivedAt: null },
      { id: "f2", archivedAt: "2026-12-01T00:00:00Z" },
    ]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("answers the live presets, templates and project fields, and nobody's name", async () => {
    const response = await GET(address());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { data } = (await response.json()) as { data: Record<string, unknown[]> };
    expect(data.presets).toEqual([{ id: "p1", name: "Post production", stages: ["Edit"] }]);
    expect(data.templates).toHaveLength(1);
    expect(data.templates?.[0]).toMatchObject({ id: "t1", recurrence: "monthly" });
    expect(data.definitions).toEqual([{ id: "f1", archivedAt: null }]);
    expect(JSON.stringify(data)).not.toContain("createdBy");
    expect(mocks.assertPermission).toHaveBeenCalledWith("projects.manage");
    expect(mocks.listDefinitions).toHaveBeenCalledWith("project");
  });

  it("refuses a signed-out caller and anyone who may not create a project, reading nothing", async () => {
    mocks.getCurrentMember.mockResolvedValueOnce(null);
    expect((await GET(address())).status).toBe(401);
    mocks.assertPermission.mockRejectedValueOnce(new AppError("FORBIDDEN"));
    expect((await GET(address())).status).toBe(403);
    expect(mocks.listProjectTemplates).not.toHaveBeenCalled();
    expect(mocks.listStagePresets).not.toHaveBeenCalled();
  });
});
