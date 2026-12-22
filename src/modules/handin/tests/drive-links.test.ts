import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The taps on a pasted Drive link and how one is read (v5.5): what leaves the browser is checked, the address is taken
 * apart and never kept, its key is stored sealed, and what Google is asked starts after the answer.
 */
vi.mock("server-only", () => ({}));
const permission = vi.fn(async () => undefined);
vi.mock("@/core/permissions/server", () => ({ assertPermission: permission }));
vi.mock("@/core/lib/revalidate-screens", () => ({ revalidateScreens: vi.fn() }));
const lookNow = vi.fn(async () => undefined);
vi.mock("@/modules/drive-links", () => ({ lookNow }));
const later: (() => unknown)[] = [];
vi.mock("next/server", () => ({ after: (work: () => unknown) => later.push(work) }));

let asked: [string, Record<string, unknown>][];
let answer: { data: unknown; error: unknown };
vi.mock("@/core/db/server", () => ({
  createServerSupabase: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      asked.push([name, args]);
      return answer;
    },
  }),
}));

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id.apps.googleusercontent.com");
vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "a-secret-value");
vi.stubEnv("DRIVE_TOKEN_KEY", KEY);
vi.stubEnv("GOOGLE_DRIVE_API_KEY", "a-key-of-some-length");

const { decryptToken, encryptToken } = await import("@/core/drive/token-crypto");
const actions = await import("../actions/drive-links");
const { toDriveLink } = await import("../data/drive-links");
const { isLateNow } = await import("@/core/lib/one-truth");

const TASK = "11111111-1111-4111-8111-111111111111";
const LINK = "22222222-2222-4222-8222-222222222222";
const FOLDER = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

beforeEach(() => {
  asked = [];
  answer = { data: LINK, error: null };
  later.length = 0;
  lookNow.mockClear();
  permission.mockClear();
  vi.stubEnv("GOOGLE_DRIVE_API_KEY", "a-key-of-some-length");
});

const paste = (text: string, onBehalfOf: string | null = null) =>
  actions.pasteDriveLink({ taskId: TASK, text, onBehalfOf });

describe("pasting a link", () => {
  it("takes the id and the key out of the message it came in, seals the key, and looks after answering", async () => {
    const text = `Here it is: https://drive.google.com/drive/folders/${FOLDER}?resourcekey=0-abc&usp=sharing.`;
    await expect(paste(text)).resolves.toEqual({ ok: true, data: { linkId: LINK } });
    const [[name, args]] = asked as [[string, Record<string, string>]];
    expect(name).toBe("drive_link_paste");
    expect(args).toMatchObject({ p_task_id: TASK, p_source_id: FOLDER });
    expect(JSON.stringify(args)).not.toContain("0-abc");
    await expect(decryptToken(args.p_source_key_sealed!, KEY)).resolves.toBe("0-abc");
    expect(lookNow).not.toHaveBeenCalled();
    await later[0]!();
    expect(lookNow).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it.each([
    ["", "Paste a Google Drive link first."],
    ["it's on WeTransfer", "This isn't a Google Drive link."],
    [
      "https://drive.google.com/drive/my-drive",
      "This opens a Drive page, not one file or folder. Open the folder, then copy its link.",
    ],
    [
      `https://drive.google.com/drive/folders/${FOLDER} https://drive.google.com/drive/folders/${FOLDER}x`,
      "There is more than one link here. Paste them one at a time.",
    ],
  ])("refuses %j in plain words, before the database is asked", async (text, message) => {
    await expect(paste(text)).resolves.toMatchObject({
      ok: false,
      error: { code: "VALIDATION", message },
    });
    expect(asked).toEqual([]);
    expect(later).toEqual([]);
  });

  it("isn't taken where the key to look at a link is missing", async () => {
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "");
    await expect(paste(`https://drive.google.com/drive/folders/${FOLDER}`)).resolves.toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
    expect(asked).toEqual([]);
  });

  it("is refused by the database to whoever may not", async () => {
    answer = {
      data: null,
      error: { message: "FORBIDDEN", details: "You can't add files to this task.", code: "P0001" },
    };
    await expect(paste(`https://drive.google.com/drive/folders/${FOLDER}`)).resolves.toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(later).toEqual([]);
  });
});

describe("late or on time", () => {
  const due = "2026-12-22T12:30:00.000Z";
  const at = (time: string) => new Date(`2026-12-22T${time}:00.000Z`);

  it("is by when the version was all there, not by how long Google took", () => {
    expect(isLateNow({ dueAt: due, judgedAt: null }, at("12:29"))).toBe(false);
    expect(isLateNow({ dueAt: due, judgedAt: null }, at("15:30"))).toBe(true);
    // Pasted at 5:00 pm, due at 6:00 pm, copied at 9:00 pm.
    expect(isLateNow({ dueAt: due, judgedAt: "2026-12-22T11:30:00.000Z" }, at("15:30"))).toBe(
      false,
    );
    expect(isLateNow({ dueAt: due, judgedAt: "2026-12-22T13:00:00.000Z" }, at("15:30"))).toBe(true);
  });
});

describe("the taps on a link", () => {
  it.each([
    ["startDriveLink", "drive_link_start"],
    ["retryDriveLink", "drive_link_retry"],
    ["leaveOutDriveLink", "drive_link_left_out"],
    ["putBackDriveLink", "drive_link_put_back"],
  ] as const)(
    "%s calls %s, for oneself or a freelancer, then has Google asked",
    async (tap, name) => {
      await expect(actions[tap]({ linkId: LINK, onBehalfOf: null })).resolves.toEqual({
        ok: true,
        data: null,
      });
      await actions[tap]({ linkId: LINK, onBehalfOf: TASK });
      expect(asked).toEqual([
        [name, { p_link_id: LINK }],
        [name, { p_link_id: LINK, p_on_behalf_of: TASK }],
      ]);
      expect(permission).toHaveBeenCalledWith("tasks.work");
      await later[0]!();
      expect(lookNow).toHaveBeenCalledExactlyOnceWith(LINK);
    },
  );
});

describe("✕ on a link nobody had asked to copy", () => {
  it("says so, and is refused once somebody has: the card asks first then", async () => {
    answer = {
      data: null,
      error: {
        message: "CONFLICT",
        details: "Somebody has started copying this link.",
        code: "P0001",
      },
    };
    await expect(
      actions.leaveOutDriveLink({ linkId: LINK, onBehalfOf: null, unstarted: true }),
    ).resolves.toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(asked).toEqual([["drive_link_left_out", { p_link_id: LINK, p_unstarted: true }]]);
    expect(later).toEqual([]);
  });
});

describe("a link as it is read", () => {
  const raw = {
    id: LINK,
    kind: "folder",
    state: "partly",
    bytes: "750000000000",
    bytes_copied: "12",
    source_id: null,
    source_key: null,
    drive_id: null,
  } as unknown as Parameters<typeof toDriveLink>[0];

  it("gives the address again only where the database gave its id, with its key opened", async () => {
    await expect(toDriveLink(raw)).resolves.toMatchObject({ url: null, driveId: null });
    const shown = await toDriveLink({
      ...raw,
      source_id: FOLDER,
      source_key: await encryptToken("0-abc", KEY),
      drive_id: "1Copy",
    });
    expect(shown).toMatchObject({
      bytes: 750_000_000_000,
      bytesCopied: 12,
      url: `https://drive.google.com/drive/folders/${FOLDER}?resourcekey=0-abc`,
      driveId: "1Copy",
    });
    // Neither the sealed key nor the raw id goes to the browser beside it.
    expect(Object.keys(shown)).not.toContain("source_key");
  });

  it("still opens when its key can't be read any more, and before anyone knows what it is", async () => {
    await expect(
      toDriveLink({ ...raw, kind: null, source_id: FOLDER, source_key: "v1.other.key" }),
    ).resolves.toMatchObject({ url: `https://drive.google.com/open?id=${FOLDER}` });
  });
});
