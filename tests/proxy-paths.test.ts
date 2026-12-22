import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { isFilePath } from "@/core/auth/paths";
import { config, default as proxy } from "@/proxy";

const getClaims = vi.fn();

vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));
vi.mock("@/core/db", () => ({
  publicSupabaseEnv: () => ({ url: "http://127.0.0.1:54321", publishableKey: "pk" }),
  sessionCookieOptions: () => ({ httpOnly: true, sameSite: "lax", secure: false }),
}));

/**
 * Which requests `src/proxy.ts` gets, by Next's own reading of its rules (v7.5, ARCHITECTURE §18.5):
 * every page, every action whatever its address, and no file.
 */
const ACTION = { "next-action": "40".padEnd(42, "0"), "content-type": "text/plain;charset=UTF-8" };
const FORM = { "content-type": "multipart/form-data; boundary=x" };

describe("what the proxy gets (v7.5)", () => {
  const FILES = [
    "/sw.js",
    "/manifest.webmanifest",
    "/favicon.ico",
    "/icons/icon-192.png",
    "/_next/static/chunks/a.js",
    "/_next/image",
    "/guide/today.webp",
    "/robots.txt",
  ];
  const PAGES = ["/", "/today", "/tasks/5f0c", "/upload", "/api/health", "/offline"];
  const reaches = (url: string, headers: Record<string, string> = {}) =>
    unstable_doesMiddlewareMatch({ config, url: `https://app.example${url}`, headers });

  it("its first rule is the same expression as isFilePath", () => {
    const first = new RegExp(`^${String(config.matcher[0])}$`);
    for (const path of [...FILES, "/tasks/5f0c.png"]) {
      expect(first.test(path), path).toBe(false);
      expect(isFilePath(path), path).toBe(true);
      expect(reaches(path), path).toBe(false);
    }
    for (const path of PAGES) {
      expect(first.test(path), path).toBe(true);
      expect(isFilePath(path), path).toBe(false);
      expect(reaches(path), path).toBe(true);
    }
  });

  it("an action reaches it on any path", () => {
    for (const path of [...FILES, ...PAGES]) {
      expect(reaches(path, ACTION), path).toBe(true);
      expect(reaches(path, FORM), path).toBe(true);
    }
  });

  it("a file asked for on the Worker, where only a rule's path is read, goes by untouched", async () => {
    for (const path of FILES) {
      const response = await proxy(new NextRequest(`https://app.example${path}`));
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
      expect(response.headers.get("server-timing"), path).toBeNull();
    }
    expect(getClaims).not.toHaveBeenCalled();
  });
});
