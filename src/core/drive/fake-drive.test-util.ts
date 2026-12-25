/**
 * An in-memory Google Drive for the unit tests of the copy (v5.5): enough of Drive API v3 for MaxOff's
 * calls, answering as Google documents (22 Dec 2026). **Where Google says nothing, it does the worse
 * thing**, so the code cannot lean on luck:
 *
 * - a folder the account may no longer see lists as empty (no error);
 * - a call that never answers may have done its work;
 * - the 750 GB a day refusal looks exactly like "slow down";
 * - a chosen id on a Google document is refused.
 *
 * Never real Google: `fetch` answers from `items` alone and throws on any other address.
 */
import type { Fetch } from "./google";

const FOLDER = "application/vnd.google-apps.folder";

export type FakeItem = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  md5: string | null;
  parents: string[];
  /** `studio`: the connected account's own. */
  owner: "studio" | "other";
  /** May the studio's account see it (shared with it, or by link)? */
  visible: boolean;
  /** "Anyone with the link": may a stranger see it, with no account? Off for one shared with the studio only. */
  open: boolean;
  /** Its owner limited this folder: it shows in its parent, and lists as empty with no error. */
  canList: boolean;
  /** Needed in the request header when set. */
  resourceKey: string | null;
  canCopy: boolean;
  trashed: boolean;
  createdTime: string;
  modifiedTime: string;
  appProperties: Record<string, string>;
  description: string | null;
  shortcut: { targetId: string; targetResourceKey?: string } | null;
};

export type FakeCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  headers: Record<string, string>;
};

type Refusal = { status: number; reason?: string; message?: string };

/** A fault for the calls that match: refuse, drop the line, or never answer. */
export type Fault = {
  when: (call: FakeCall) => boolean;
  /** How many matching calls it lasts; every one when left out. */
  times?: number;
  refuse?: Refusal;
  /** The connection drops: before the work, or after it is done. */
  drop?: "before" | "after";
  /** Never answers, until the caller gives up: with the work done, or not. */
  hang?: "before" | "after";
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const refusal = ({ status, reason, message }: Refusal) =>
  json(status, {
    error: {
      code: status,
      message: message ?? reason ?? "Refused",
      errors: [{ domain: "global", reason: reason ?? "", message: message ?? reason ?? "" }],
    },
  });

export class FakeDrive {
  readonly items = new Map<string, FakeItem>();
  readonly calls: FakeCall[] = [];
  /** The studio's folders shared as "anyone with the link" (`shareWithLink`). */
  readonly shared = new Set<string>();
  faults: Fault[] = [];
  /** The access token Google accepts now; anything else is a 401. */
  token = "token-1";
  /** The API key Google takes for a stranger's look. */
  apiKey = "key-1";
  /** The studio's space. `used` grows with every copy. */
  totalBytes = 2_000_000_000_000;
  usedBytes = 100_000_000_000;
  /** Google's daily allowance, and what went against it. */
  dailyBytes = 750_000_000_000;
  dayBytes = 0;
  /** Runs before each call: a spec changes the source or the access in the middle of a copy. */
  onCall: ((call: FakeCall, count: number) => void) | null = null;
  /** How many items a page of a listing holds at most. */
  pageSize = 1000;
  /** As Google right after a folder was opened: a stranger's next lists that come back empty. */
  lag = 0;
  private next = 1;

  /** An id in Google's shape. */
  newId(prefix = "1"): string {
    const n = String(this.next++).padStart(6, "0");
    return `${prefix}Fake${n}AbCdEfGhIjKlMnOpQrStUv`.slice(0, 33);
  }

  add(item: Partial<FakeItem> & { name: string }): FakeItem {
    const at = "2026-12-01T04:00:00.000Z";
    const full: FakeItem = {
      id: this.newId(),
      mimeType: "video/mp4",
      size: 1_000,
      md5: `${String(this.next).padStart(4, "0")}`.padEnd(32, "a"),
      parents: [],
      owner: "other",
      visible: true,
      open: true,
      canList: true,
      resourceKey: null,
      canCopy: true,
      trashed: false,
      createdTime: at,
      modifiedTime: at,
      appProperties: {},
      description: null,
      shortcut: null,
      ...item,
    };
    this.items.set(full.id, full);
    return full;
  }

  folder(name: string, more: Partial<FakeItem> = {}): FakeItem {
    return this.add({ name, mimeType: FOLDER, size: null, md5: null, ...more });
  }

  /** A folder of the studio's own Drive (where copies go). */
  studioFolder(name: string, parents: string[] = []): FakeItem {
    return this.folder(name, { owner: "studio", parents });
  }

  children(folderId: string): FakeItem[] {
    return [...this.items.values()].filter((item) => item.parents.includes(folderId));
  }

  /** The copies made so far, by name, in the order they were made. */
  copies(): FakeItem[] {
    return [...this.items.values()].filter(
      (item) => item.owner === "studio" && item.mimeType !== FOLDER,
    );
  }

  /** Calls of one kind, for counting. */
  called(method: string, path: RegExp): FakeCall[] {
    return this.calls.filter((call) => call.method === method && path.test(call.path));
  }

  readonly fetch: Fetch = async (input, init) => {
    const signal = init?.signal;
    if (signal?.aborted) throw signal.reason;
    const url = new URL(String(input));
    if (url.host !== "www.googleapis.com" && url.host !== "oauth2.googleapis.com") {
      throw new Error(`The fake Drive knows no ${url.host}`);
    }
    const text = typeof init?.body === "string" ? init.body : "";
    const call: FakeCall = {
      method: init?.method ?? "GET",
      path: url.pathname,
      query: url.searchParams,
      body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {},
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
    };
    this.calls.push(call);
    this.onCall?.(call, this.calls.length);

    const fault = this.faults.find((one) => one.times !== 0 && one.when(call));
    if (fault) {
      if (fault.times !== undefined) fault.times -= 1;
      if (fault.refuse) return refusal(fault.refuse);
      if (fault.drop === "after" || fault.hang === "after") this.answer(call);
      if (fault.hang) {
        return new Promise((_, reject) => {
          signal?.addEventListener("abort", () => reject(signal.reason as Error));
        });
      }
      throw new TypeError("fetch failed");
    }
    return this.answer(call);
  };

  private stranger(call: FakeCall): boolean {
    return call.headers["x-goog-api-key"] !== undefined;
  }

  private sees(item: FakeItem | undefined, call: FakeCall): item is FakeItem {
    if (!item) return false;
    if (this.stranger(call)) {
      if (!item.open || item.owner === "studio") return false;
    } else if (item.owner === "studio") {
      return true;
    } else if (!item.visible) {
      return false;
    }
    const keys = (call.headers["x-goog-drive-resource-keys"] ?? "").split(",");
    return !item.resourceKey || keys.includes(`${item.id}/${item.resourceKey}`);
  }

  private binned(item: FakeItem): boolean {
    let at: FakeItem | undefined = item;
    for (let depth = 0; at && depth < 200; depth += 1) {
      if (at.trashed) return true;
      at = at.parents[0] ? this.items.get(at.parents[0]) : undefined;
    }
    return false;
  }

  private show(item: FakeItem, stranger = false) {
    return {
      id: item.id,
      name: item.name,
      mimeType: item.mimeType,
      ...(item.size === null ? {} : { size: String(item.size) }),
      ...(item.md5 === null ? {} : { md5Checksum: item.md5 }),
      ...(item.resourceKey ? { resourceKey: item.resourceKey } : {}),
      parents: item.parents,
      ownedByMe: item.owner === "studio",
      trashed: this.binned(item),
      createdTime: item.createdTime,
      modifiedTime: item.modifiedTime,
      capabilities: {
        // Said of whoever asks: a stranger copies nothing.
        canCopy: item.mimeType !== FOLDER && !stranger && item.canCopy,
        canListChildren: item.mimeType === FOLDER && item.canList,
      },
      ...(item.shortcut ? { shortcutDetails: item.shortcut } : {}),
    };
  }

  private missing = (id: string) =>
    refusal({ status: 404, reason: "notFound", message: `File not found: ${id}.` });

  private answer(call: FakeCall): Response {
    if (this.stranger(call)) {
      if (call.headers["x-goog-api-key"] !== this.apiKey) {
        return refusal({ status: 400, reason: "badRequest", message: "API key not valid." });
      }
      if (call.method !== "GET") throw new Error("A stranger only looks");
    } else if (call.headers.authorization !== `Bearer ${this.token}`) {
      return refusal({ status: 401, reason: "authError", message: "Invalid Credentials" });
    }
    const { method, path } = call;
    if (path === "/drive/v3/about") {
      return json(200, {
        user: { emailAddress: "studio@example.com", permissionId: "studio-account" },
        storageQuota: { limit: String(this.totalBytes), usage: String(this.usedBytes) },
      });
    }
    if (path === "/drive/v3/files/generateIds") {
      const count = Number(call.query.get("count") ?? 10);
      if (count > 1000) return refusal({ status: 400, reason: "invalid" });
      return json(200, { ids: Array.from({ length: count }, () => this.newId("1New")) });
    }
    if (path === "/drive/v3/files" && method === "GET") return this.list(call);
    if (path === "/drive/v3/files" && method === "POST") return this.create(call);
    const copy = /^\/drive\/v3\/files\/([^/]+)\/copy$/.exec(path);
    if (copy && method === "POST") return this.copy(decodeURIComponent(copy[1] ?? ""), call);
    const rights = /^\/drive\/v3\/files\/([^/]+)\/permissions$/.exec(path);
    if (rights) {
      const id = decodeURIComponent(rights[1] ?? "");
      if (!this.sees(this.items.get(id), call)) return this.missing(id);
      if (method === "POST" && call.body.type === "anyone") this.shared.add(id);
      return json(200, {
        permissions: this.shared.has(id) ? [{ type: "anyone", role: "reader" }] : [],
      });
    }
    const one = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (one) {
      const id = decodeURIComponent(one[1] ?? "");
      const item = this.items.get(id);
      if (!this.sees(item, call)) return this.missing(id);
      if (method === "PATCH") {
        if (typeof call.body.name === "string") item.name = call.body.name;
        if (typeof call.body.trashed === "boolean") item.trashed = call.body.trashed;
        return json(200, { id });
      }
      if (method === "GET") return json(200, this.show(item, this.stranger(call)));
    }
    throw new Error(`The fake Drive has no ${method} ${path}`);
  }

  private list(call: FakeCall): Response {
    const q = call.query.get("q") ?? "";
    const parent = /'([^']+)' in parents/.exec(q)?.[1];
    const marker = /appProperties has \{ key='([^']+)' and value='([^']+)' \}/.exec(q);
    if (!parent) throw new Error(`The fake Drive cannot answer q=${q}`);
    // A folder the account cannot see: Google documents no error, so an empty list is answered.
    const holder = this.items.get(parent);
    if (!this.sees(holder, call)) {
      return this.stranger(call) ? this.missing(parent) : json(200, { files: [] });
    }
    if (!holder.canList) return json(200, { files: [] });
    if (call.query.get("includeItemsFromAllDrives") !== "true" && !marker && !/name = /.test(q)) {
      throw new Error("A shared drive's items need includeItemsFromAllDrives");
    }
    const name = /name = '((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    const found = this.children(parent).filter(
      (item) =>
        !this.binned(item) &&
        (this.stranger(call) ? item.open : item.owner === "studio" || item.visible) &&
        (name === undefined || item.name === name) &&
        (!marker || item.appProperties[marker[1] ?? ""] === marker[2]),
    );
    if (this.lag > 0 && this.stranger(call)) {
      this.lag -= 1;
      return json(200, { files: [] });
    }
    const size = Math.min(Number(call.query.get("pageSize") ?? 100), this.pageSize);
    const from = Number(call.query.get("pageToken") ?? 0);
    const page = found.slice(from, from + size);
    return json(200, {
      files: page.map((item) => this.show(item, this.stranger(call))),
      ...(from + size < found.length ? { nextPageToken: String(from + size) } : {}),
    });
  }

  private create(call: FakeCall): Response {
    const { id, name, mimeType, parents, appProperties, description } = call.body as {
      id?: string;
      name?: string;
      mimeType?: string;
      parents?: string[];
      appProperties?: Record<string, string>;
      description?: string;
    };
    const parent = parents?.[0];
    if (parent && !this.items.has(parent)) return this.missing(parent);
    if (id && this.items.has(id)) {
      return refusal({ status: 409, message: "A file already exists with the provided ID." });
    }
    const made = this.add({
      ...(id ? { id } : {}),
      name: name ?? "",
      mimeType: mimeType ?? FOLDER,
      size: null,
      md5: null,
      parents: parents ?? [],
      owner: "studio",
      appProperties: appProperties ?? {},
      description: description ?? null,
    });
    return json(200, { id: made.id });
  }

  private copy(sourceId: string, call: FakeCall): Response {
    const source = this.items.get(sourceId);
    if (!this.sees(source, call)) return this.missing(sourceId);
    const body = call.body as {
      id?: string;
      name?: string;
      parents?: string[];
      appProperties?: Record<string, string>;
      description?: string;
    };
    const doc = source.mimeType.startsWith("application/vnd.google-apps.");
    if (body.id && doc) {
      return refusal({
        status: 400,
        reason: "invalid",
        message: "Generated IDs are not supported for Docs Editors formats.",
      });
    }
    if (body.id && this.items.has(body.id)) {
      return refusal({ status: 409, message: "A file already exists with the provided ID." });
    }
    if (source.mimeType === FOLDER || !source.canCopy) {
      return refusal({
        status: 403,
        reason: "cannotCopyFile",
        message: "This file cannot be copied by the user.",
      });
    }
    const parent = body.parents?.[0];
    if (!parent) throw new Error("A copy must name its folder");
    if (!this.items.has(parent)) return this.missing(parent);
    const size = source.size ?? 0;
    if (this.usedBytes + size > this.totalBytes) {
      return refusal({
        status: 403,
        reason: "storageQuotaExceeded",
        message: "The user's Drive storage quota has been exceeded.",
      });
    }
    if (this.dayBytes + size > this.dailyBytes) {
      // Google documents no error of its own for the day's limit.
      return refusal({
        status: 403,
        reason: "userRateLimitExceeded",
        message: "User rate limit exceeded.",
      });
    }
    this.dayBytes += size;
    this.usedBytes += size;
    const made = this.add({
      ...(body.id ? { id: body.id } : {}),
      name: body.name ?? source.name,
      mimeType: source.mimeType,
      size: source.size,
      md5: source.md5,
      parents: [parent],
      owner: "studio",
      appProperties: body.appProperties ?? {},
      description: body.description ?? null,
      createdTime: "2026-12-22T06:00:00.000Z",
    });
    return json(200, this.show(made));
  }
}
