import { type Page } from "@playwright/test";

export type Api = <T>(path: string, body?: Record<string, unknown>) => Promise<T>;

/** PostgREST as the signed-in member: the token the app itself uses, from the walk's cookies. */
export async function asMember(page: Page): Promise<Api> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const apikey =
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const chunks = (await page.context().cookies())
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const raw = decodeURIComponent(chunks.map((cookie) => cookie.value).join(""));
  const json = Buffer.from(raw.replace(/^base64-/, ""), "base64url").toString("utf8");
  const { access_token: token } = JSON.parse(json) as { access_token: string };
  return async <T>(path: string, body?: Record<string, unknown>) => {
    const answer = await fetch(`${url}/rest/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { apikey, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : null,
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${path.split("?")[0] ?? path}: ${answer.status} ${text}`);
    return (text ? JSON.parse(text) : null) as T;
  };
}
