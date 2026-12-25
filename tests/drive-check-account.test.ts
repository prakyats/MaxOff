import { describe, expect, it } from "vitest";

import { refusedDrive, TEST_DRIVE_AT_MOST } from "../scripts/staging/check-account";

const GB = 1_000_000_000;
const small = { email: "small@example.com", totalBytes: 15 * GB };
const big = { email: "Big.One@example.com", totalBytes: 5_000 * GB };

describe("whose Drive the staging check may work in", () => {
  it("a test account's, by its size, when nobody is named", () => {
    expect(refusedDrive(small, undefined)).toBeNull();
    expect(refusedDrive(small, "")).toBeNull();
    expect(refusedDrive({ ...small, totalBytes: TEST_DRIVE_AT_MOST }, " ")).toBeNull();
  });

  it("never a bigger one, or one without a limit, that nobody named", () => {
    expect(
      refusedDrive({ ...small, totalBytes: TEST_DRIVE_AT_MOST + 1 }, undefined),
    ).not.toBeNull();
    expect(refusedDrive(big, undefined)).not.toBeNull();
    expect(refusedDrive(big, "  ")).not.toBeNull();
    expect(refusedDrive({ ...big, totalBytes: null }, undefined)).not.toBeNull();
  });

  it("a bigger one its owner named, in any case and with spaces around it", () => {
    expect(refusedDrive(big, " big.one@EXAMPLE.com\n")).toBeNull();
    expect(refusedDrive({ ...big, totalBytes: null }, "Big.One@example.com")).toBeNull();
  });

  it("no other than the named one, however small or alike", () => {
    expect(refusedDrive(small, "big.one@example.com")).not.toBeNull();
    for (const alike of ["bigone@example.com", "big.one@example.co", "*", "big.one@example.com.in"])
      expect(refusedDrive(big, alike), alike).not.toBeNull();
  });

  it("says nobody's address", () => {
    for (const named of [undefined, "someone.else@example.com"])
      expect(refusedDrive(big, named)).not.toMatch(/@|big\.one|someone|example/i);
  });
});
