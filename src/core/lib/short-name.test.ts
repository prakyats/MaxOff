import { describe, expect, it } from "vitest";

import { nameShortener } from "./short-name";

describe("nameShortener (owner 20 Dec 2026)", () => {
  it("names people by first name when nobody shares it", () => {
    const short = nameShortener(["Asha Nair", "Ravi Kumar", "Meera Iyer"]);
    expect(short("Asha Nair")).toBe("Asha");
    expect(short("Ravi Kumar")).toBe("Ravi");
  });

  it("adds the last name's initial when two active people share a first name", () => {
    const short = nameShortener(["Ravi Kumar", "Ravi Shetty", "Asha Nair"]);
    expect(short("Ravi Kumar")).toBe("Ravi K");
    expect(short("Ravi Shetty")).toBe("Ravi S");
    expect(short("Asha Nair")).toBe("Asha");
  });

  it("falls back to the full name when the initial clashes too, or there is no last name", () => {
    const short = nameShortener(["Ravi Kumar", "Ravi Kamath", "Ravi"]);
    expect(short("Ravi Kumar")).toBe("Ravi Kumar");
    expect(short("Ravi Kamath")).toBe("Ravi Kamath");
    expect(short("Ravi")).toBe("Ravi");
  });

  it("matches first names whatever their case and spacing", () => {
    const short = nameShortener(["ravi kumar", "Ravi  Shetty"]);
    expect(short("Ravi  Shetty")).toBe("Ravi S");
  });

  it("shortens a name outside the roster against it", () => {
    const short = nameShortener(["Ravi Kumar", "Asha Nair"]);
    expect(short("Neha Kapoor")).toBe("Neha");
    expect(short("Ravi Shetty")).toBe("Ravi S");
  });

  it("does not let a person clash with themself", () => {
    expect(nameShortener(["Ravi Kumar"])("Ravi Kumar")).toBe("Ravi");
  });
});
