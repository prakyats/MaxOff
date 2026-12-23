/**
 * How long a request's body may be, checked at the Worker's entry (`worker/entry.js`; v7.5,
 * ARCHITECTURE §18.5). Next takes 1 MB for an action, and everything else a screen sends is far
 * shorter: a file goes straight to storage or to Google, never through here.
 */
export const BODY_MAX_BYTES = 1024 * 1024;

/**
 * The request to go on with, or null when its body is longer. A browser always states the length;
 * a body that states none (Next passing an action on to another of its pages) is counted, and goes
 * on whole. A GET's body is nobody's: the app reads none.
 */
export async function withinBodyLimit(request: Request): Promise<Request | null> {
  if (!request.body || request.method === "GET" || request.method === "HEAD") return request;
  const stated = request.headers.get("content-length");
  if (stated !== null) {
    return /^\d+$/.test(stated) && Number(stated) <= BODY_MAX_BYTES ? request : null;
  }
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.byteLength;
  }
  return new Request(request, { body });
}
