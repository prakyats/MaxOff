/**
 * What a pasted Google Drive link points at (v5.5, ADR-0010 amendment). Pure: the paste box and the
 * server read a link with the same rules. **The pasted address is never opened, stored or shown
 * again**: only the item's id and its resource key are taken from it, and `driveItemUrl` builds
 * MaxOff's own link from those, so no other address can hide behind a "Drive link".
 *
 * A person often pastes the whole message the link came in, so the one Drive link in a text is
 * found; two different ones are refused ("paste one link at a time").
 */

/** What the address says it is. Google decides (`files.get`): an `open?id=` link says nothing. */
export type PastedKind = "folder" | "file" | "unknown";

export type PastedLink =
  | { ok: true; id: string; resourceKey: string | null; kind: PastedKind }
  | {
      ok: false;
      reason:
        /** Nothing was pasted. */
        | "empty"
        /** No Google Drive or Google Docs address in it. */
        | "not_drive"
        /** A Drive page that is not one file or folder ("My Drive", "Shared with me"). */
        | "no_item"
        /** Two or more different files or folders. */
        | "several";
    };

/** What a paste that is no one Drive link says to the person: under the box, and as the action's refusal. */
export function pastedLinkProblem(reason: Extract<PastedLink, { ok: false }>["reason"]): string {
  switch (reason) {
    case "empty":
      return "Paste a Google Drive link first.";
    case "not_drive":
      return "This isn't a Google Drive link.";
    case "no_item":
      return "This opens a Drive page, not one file or folder. Open the folder, then copy its link.";
    case "several":
      return "There is more than one link here. Paste them one at a time.";
  }
}

/** Longer than any Drive link with its message around it; anything more is not a pasted link. */
export const PASTED_TEXT_MAX = 4_000;

const HOSTS = new Set(["drive.google.com", "docs.google.com", "drive.usercontent.google.com"]);
const ID = /^[A-Za-z0-9_-]{10,200}$/;
const RESOURCE_KEY = /^[A-Za-z0-9_-]{1,200}$/;
/** Google's own editors: `docs.google.com/<editor>/d/<id>/…`. */
const EDITORS = new Set(["document", "spreadsheets", "presentation", "drawings", "forms", "file"]);

type Item = { id: string; resourceKey: string | null; kind: PastedKind };

function idAfter(parts: readonly string[], marker: string): string | null {
  const at = parts.indexOf(marker);
  const id = at >= 0 ? parts[at + 1] : undefined;
  return id && ID.test(id) ? id : null;
}

/** A phone's address names every folder on the way there: the last one is the one that is open. */
function folderIn(parts: readonly string[]): string | null {
  const at = parts.indexOf("folders");
  const after = at >= 0 ? parts.slice(at + 1) : [];
  const end = after.findIndex((part) => !ID.test(part));
  return after[(end === -1 ? after.length : end) - 1] ?? null;
}

/** One address: the item it names, `null` for a Drive page that names none, `undefined` = not Drive. */
function readAddress(address: string): Item | null | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  // The exact host: "drive.google.com.example.com" and "drive.google.com@example.com" are not Drive.
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (!HOSTS.has(url.hostname.toLowerCase())) return undefined;

  const parts = url.pathname.split("/").filter(Boolean);
  const key = url.searchParams.get("resourcekey");
  const resourceKey = key && RESOURCE_KEY.test(key) ? key : null;
  const queryId = url.searchParams.get("id");
  const byQuery = queryId && ID.test(queryId) ? queryId : null;

  // …/drive/folders/<id>, …/drive/u/0/folders/<id>, …/folderview?id=<id>
  // (…/drive/mobile/folders/<parent>/<id> on a phone)
  const folder = folderIn(parts);
  if (folder) return { id: folder, resourceKey, kind: "folder" };
  if (parts.includes("folderview") && byQuery) return { id: byQuery, resourceKey, kind: "folder" };

  // …/file/d/<id>/view, docs.google.com/document/d/<id>/edit (also /document/u/0/d/<id>).
  // "d/e/<id>" is a published copy: a web page, not the file.
  if (parts.some((part) => EDITORS.has(part))) {
    const file = idAfter(parts, "d");
    if (file) return { id: file, resourceKey, kind: "file" };
  }
  // …/open?id=<id>, …/uc?id=<id>, drive.usercontent.google.com/download?id=<id>
  if (byQuery) return { id: byQuery, resourceKey, kind: "unknown" };
  return null;
}

export function readPastedLink(text: string): PastedLink {
  const pasted = text.trim();
  if (pasted === "") return { ok: false, reason: "empty" };
  // An address in a message ends at a space, a quote or a bracket; a full stop or a comma after it
  // is the sentence's. A link pasted without "https://" is read as one.
  const addresses =
    pasted
      .slice(0, PASTED_TEXT_MAX)
      .match(/(?:https?:\/\/|\b(?:drive|docs)\.google\.com\/)[^\s"'<>()[\]{}]+/gi) ?? [];
  const items = new Map<string, Item>();
  let page = false;
  for (const found of addresses) {
    const address = found.replace(/[.,;:!?*]+$/, "");
    const item = readAddress(/^https?:/i.test(address) ? address : `https://${address}`);
    if (item === undefined) continue;
    if (item === null) {
      page = true;
      continue;
    }
    const known = items.get(item.id);
    // The same item twice (a link and its preview) is one; the address that carries a key wins.
    if (!known) items.set(item.id, item);
    else if (!known.resourceKey && item.resourceKey) known.resourceKey = item.resourceKey;
  }
  if (items.size > 1) return { ok: false, reason: "several" };
  const [only] = items.values();
  if (!only) return { ok: false, reason: page ? "no_item" : "not_drive" };
  return { ok: true, ...only };
}

/** MaxOff's own link to a Drive item (an Admin's "Open in Drive", the pasted link shown again). */
export function driveItemUrl(item: {
  id: string;
  /** Null: not known yet, so Google is left to say what it is. */
  folder: boolean | null;
  resourceKey?: string | null;
}): string {
  const id = encodeURIComponent(item.id);
  if (item.folder === null) {
    const key = item.resourceKey ? `&resourcekey=${encodeURIComponent(item.resourceKey)}` : "";
    return `https://drive.google.com/open?id=${id}${key}`;
  }
  const path = item.folder ? `drive/folders/${id}` : `file/d/${id}/view`;
  const query = item.resourceKey ? `?resourcekey=${encodeURIComponent(item.resourceKey)}` : "";
  return `https://drive.google.com/${path}${query}`;
}
