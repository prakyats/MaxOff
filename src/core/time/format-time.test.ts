import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import {
  formatDateTime,
  formatHour,
  formatListDay,
  formatShortDay,
  formatTime,
  formatWallTime,
  isYearAway,
} from "./ist";

describe("formatTime (B1: one time format)", () => {
  it("is lower-case on the 12-hour clock, in IST", () => {
    expect(formatTime("2026-10-19T12:30:00Z")).toBe("6 pm");
    expect(formatTime("2026-10-19T04:21:00Z")).toBe("9:51 am");
  });

  it("shows midnight and noon as 12", () => {
    expect(formatTime("2026-10-19T18:30:00Z")).toBe("12 am");
    expect(formatTime("2026-10-19T06:30:00Z")).toBe("12 pm");
  });
});

describe("formatListDay (the calm Attendance and Claims, 23 Dec 2026)", () => {
  const TODAY = "2026-12-23";
  it("says the day and its month, and the year only once it is a year away", () => {
    expect(formatListDay("2026-12-14", TODAY)).toBe("Mon 14 Dec");
    expect(formatListDay("2027-01-08", TODAY)).toBe("Fri 8 Jan");
    expect(formatListDay("2025-12-24", TODAY)).toBe("Wed 24 Dec");
    expect(formatListDay("2025-12-23", TODAY)).toBe("Tue 23 Dec 2025");
    expect(formatListDay("2025-11-03", TODAY)).toBe("Mon 3 Nov 2025");
  });
  it("counts a year from the same day, 29 February included", () => {
    expect(isYearAway("2027-12-22", TODAY)).toBe(false);
    expect(isYearAway("2027-12-23", TODAY)).toBe(true);
    expect(isYearAway("2027-02-28", "2028-02-29")).toBe(true);
    expect(isYearAway("2027-03-01", "2028-02-29")).toBe(false);
  });
});

describe("formatShortDay (the Owner's Today, 22 Dec 2026)", () => {
  it("leaves the month out in today's month only", () => {
    expect(formatShortDay("2026-12-21", "2026-12-22")).toBe("Mon 21");
    expect(formatShortDay("2026-11-30", "2026-12-01")).toBe("Mon 30 Nov");
    expect(formatShortDay("2027-12-22", "2026-12-22")).toBe("Wed 22 Dec");
  });
});

describe("formatDateTime", () => {
  it("joins an IST date and the time", () => {
    expect(formatDateTime("2026-10-19T12:30:00Z")).toBe("19 Oct, 6 pm");
    expect(formatDateTime("2026-10-19T12:30:00Z", "EEE d MMM")).toBe("Mon 19 Oct, 6 pm");
  });

  it("takes the date from IST across midnight UTC", () => {
    expect(formatDateTime("2026-10-19T19:00:00Z")).toBe("20 Oct, 12:30 am");
  });
});

describe("formatWallTime", () => {
  it("shows a stored wall-clock time the same way", () => {
    expect(formatWallTime("05:00")).toBe("5 am");
    expect(formatWallTime("18:00")).toBe("6 pm");
    expect(formatWallTime("20:30:00")).toBe("8:30 pm");
    expect(formatWallTime("00:15")).toBe("12:15 am");
    expect(formatWallTime("12:00")).toBe("12 pm");
  });

  it("refuses anything else", () => {
    expect(() => formatWallTime("25:00")).toThrow(RangeError);
    expect(() => formatWallTime("6 pm")).toThrow(RangeError);
  });
});

/** Every `.ts`/`.tsx` file under `src/`, tests and `core/time` itself left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("no other time format in src/ (B1)", () => {
  it("passes no time token (h, H, m, a) to a date pattern outside core/time", () => {
    const root = join(__dirname, "..", "..");
    const timeDir = join(root, "core", "time");
    const offenders = sources(root)
      .filter((path) => !path.startsWith(timeDir))
      .flatMap((path) => {
        const text = readFileSync(path, "utf8");
        const found: string[] = [];
        // formatIST(…, "pattern") and date-fns style constants such as `"d MMM, h:mm a"`.
        for (const match of text.matchAll(
          /formatIST\([^;"()]*(?:\([^()]*\)[^;"()]*)*,\s*"([^"]*)"\)/g,
        )) {
          if (/[hHma]/.test((match[1] ?? "").replace(/'[^']*'/g, ""))) {
            found.push(`${relative(root, path)}: "${match[1]}"`);
          }
        }
        for (const match of text.matchAll(/"([^"\n]*\b(?:h|HH):mm[^"\n]*)"/g)) {
          found.push(`${relative(root, path)}: "${match[1]}"`);
        }
        if (/toLocaleTimeString|hour12|hour:\s*"/.test(text)) found.push(relative(root, path));
        return found;
      });
    expect(offenders).toEqual([]);
  });
});

describe("formatHour", () => {
  it("says an hour in 12-hour words with no minutes", () => {
    expect(formatHour(0)).toBe("12 am");
    expect(formatHour(1)).toBe("1 am");
    expect(formatHour(10)).toBe("10 am");
    expect(formatHour(12)).toBe("12 pm");
    expect(formatHour(13)).toBe("1 pm");
    expect(formatHour(23)).toBe("11 pm");
  });

  it("refuses what is not an hour of the day", () => {
    expect(() => formatHour(24)).toThrow(RangeError);
    expect(() => formatHour(-1)).toThrow(RangeError);
    expect(() => formatHour(1.5)).toThrow(RangeError);
  });
});
