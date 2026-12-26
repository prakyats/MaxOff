import { describe, expect, it } from "vitest";

import { driveItemUrl, PASTED_TEXT_MAX, readPastedLink } from "./pasted-link";

// Made-up ids in Google's shape; none belongs to a real file.
const FOLDER = "1AAAAbbbbCCCCddddEEEEffffGGGGhhhh_";
const FILE = "1ZZZZyyyyXXXXwwwwVVVVuuuuTTTTssss-";
const KEY = "0-abcDEF123_xyz";

describe("readPastedLink", () => {
  it.each([
    [`https://drive.google.com/drive/folders/${FOLDER}`, FOLDER, "folder"],
    [`https://drive.google.com/drive/folders/${FOLDER}?usp=sharing`, FOLDER, "folder"],
    [`https://drive.google.com/drive/u/0/folders/${FOLDER}`, FOLDER, "folder"],
    [`https://drive.google.com/drive/mobile/folders/${FOLDER}`, FOLDER, "folder"],
    // A phone names every folder on the way: the last is the one that is open.
    [
      `https://drive.google.com/drive/mobile/folders/1ParentParentParent/${FOLDER}?sort=13&direction=a`,
      FOLDER,
      "folder",
    ],
    [`https://drive.google.com/folderview?id=${FOLDER}`, FOLDER, "folder"],
    [`https://drive.google.com/file/d/${FILE}/view?usp=drive_link`, FILE, "file"],
    [`https://drive.google.com/file/d/${FILE}`, FILE, "file"],
    [`https://drive.google.com/open?id=${FILE}`, FILE, "unknown"],
    [`https://drive.google.com/uc?export=download&id=${FILE}`, FILE, "unknown"],
    [`https://drive.usercontent.google.com/download?id=${FILE}&export=download`, FILE, "unknown"],
    [`https://docs.google.com/document/d/${FILE}/edit#heading=h.1`, FILE, "file"],
    [`https://docs.google.com/spreadsheets/u/0/d/${FILE}/edit?gid=0`, FILE, "file"],
    [`http://drive.google.com/drive/folders/${FOLDER}`, FOLDER, "folder"],
    [`drive.google.com/drive/folders/${FOLDER}`, FOLDER, "folder"],
    [`HTTPS://DRIVE.GOOGLE.COM/drive/folders/${FOLDER}`, FOLDER, "folder"],
  ])("reads %s", (link, id, kind) => {
    expect(readPastedLink(link)).toEqual({ ok: true, id, resourceKey: null, kind });
  });

  it("keeps the resource key older links need", () => {
    expect(
      readPastedLink(`https://drive.google.com/drive/folders/${FOLDER}?resourcekey=${KEY}&usp=x`),
    ).toEqual({ ok: true, id: FOLDER, resourceKey: KEY, kind: "folder" });
    // A key that could break out of the request header is dropped, not passed on.
    expect(
      readPastedLink(
        `https://drive.google.com/file/d/${FILE}/view?resourcekey=a%0D%0AX-Evil:1,b/c`,
      ),
    ).toEqual({ ok: true, id: FILE, resourceKey: null, kind: "file" });
  });

  it("finds the one link in a pasted message", () => {
    expect(
      readPastedLink(
        `Footage from today: https://drive.google.com/drive/folders/${FOLDER}. Tell me if it opens!`,
      ),
    ).toMatchObject({ ok: true, id: FOLDER });
    expect(readPastedLink(`<https://drive.google.com/file/d/${FILE}/view>, thanks`)).toMatchObject({
      ok: true,
      id: FILE,
    });
    // The same folder twice is one link, and the address with the key wins.
    expect(
      readPastedLink(
        `https://drive.google.com/drive/folders/${FOLDER}\nhttps://drive.google.com/drive/folders/${FOLDER}?resourcekey=${KEY}`,
      ),
    ).toEqual({ ok: true, id: FOLDER, resourceKey: KEY, kind: "folder" });
    // Another site's link beside it changes nothing.
    expect(
      readPastedLink(`https://example.com/a https://drive.google.com/file/d/${FILE}/view`),
    ).toMatchObject({ ok: true, id: FILE });
  });

  it("refuses two different items", () => {
    expect(
      readPastedLink(
        `https://drive.google.com/file/d/${FILE}/view and https://drive.google.com/drive/folders/${FOLDER}`,
      ),
    ).toEqual({ ok: false, reason: "several" });
  });

  it.each([
    ["", "empty"],
    ["   \n", "empty"],
    ["the footage is on my laptop", "not_drive"],
    ["https://photos.google.com/share/abcdefghijklmnop", "not_drive"],
    ["https://www.dropbox.com/scl/fo/abcdefghijklmnop", "not_drive"],
    [`https://drive.google.com.example.com/drive/folders/${FOLDER}`, "not_drive"],
    [`https://drive.google.com@example.com/drive/folders/${FOLDER}`, "not_drive"],
    [`https://example.com/drive.google.com/drive/folders/${FOLDER}`, "not_drive"],
    [`javascript:alert("https")//drive/folders/${FOLDER}`, "not_drive"],
    ["https://drive.google.com/drive/my-drive", "no_item"],
    ["https://drive.google.com/drive/shared-with-me", "no_item"],
    ["https://drive.google.com/drive/folders/short", "no_item"],
    // A published page is a web page, not the file.
    [`https://docs.google.com/document/d/e/2PACX-${FILE}/pub`, "no_item"],
  ])("refuses %j as %s", (text, reason) => {
    expect(readPastedLink(text)).toEqual({ ok: false, reason });
  });

  it("reads no further than a message's length", () => {
    const far = `${"x".repeat(PASTED_TEXT_MAX)} https://drive.google.com/file/d/${FILE}/view`;
    expect(readPastedLink(far)).toEqual({ ok: false, reason: "not_drive" });
  });
});

describe("driveItemUrl", () => {
  it("builds MaxOff's own link, with the key when there is one", () => {
    expect(driveItemUrl({ id: FOLDER, folder: true })).toBe(
      `https://drive.google.com/drive/folders/${FOLDER}`,
    );
    expect(driveItemUrl({ id: FILE, folder: false, resourceKey: KEY })).toBe(
      `https://drive.google.com/file/d/${FILE}/view?resourcekey=${KEY}`,
    );
  });

  it("leaves it to Google while MaxOff doesn't know what the item is", () => {
    const url = driveItemUrl({ id: FOLDER, folder: null, resourceKey: KEY });
    expect(url).toBe(`https://drive.google.com/open?id=${FOLDER}&resourcekey=${KEY}`);
    expect(readPastedLink(url)).toEqual({
      ok: true,
      id: FOLDER,
      resourceKey: KEY,
      kind: "unknown",
    });
  });

  it("is read back as the same item", () => {
    const url = driveItemUrl({ id: FOLDER, folder: true, resourceKey: KEY });
    expect(readPastedLink(url)).toEqual({ ok: true, id: FOLDER, resourceKey: KEY, kind: "folder" });
  });
});
