import type { SendChunk } from "./types";

/**
 * A chunk's PUT through XMLHttpRequest, whose upload progress `fetch` does not give (review 3,
 * BS2): the page's row moves while a chunk is on its way, and the engine sees a stalled chunk.
 * The answer is handed back as a `Response`, so the engine reads Google's reply the same way.
 */
export const xhrSendChunk: SendChunk = (url, { contentRange, body, signal }, onSent) =>
  new Promise<Response>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-range", contentRange);
    xhr.upload.onprogress = (event) => onSent(event.loaded);
    xhr.onload = () => {
      const headers = new Headers();
      for (const line of xhr
        .getAllResponseHeaders()
        .trim()
        .split(/[\r\n]+/)) {
        const at = line.indexOf(":");
        if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim());
      }
      // A Response cannot carry a body with these statuses; Google's 308 has none worth reading.
      const empty = xhr.status === 204 || xhr.status === 304 || xhr.status === 308;
      try {
        resolve(new Response(empty ? null : xhr.responseText, { status: xhr.status, headers }));
      } catch {
        reject(new TypeError("Unreadable answer"));
      }
    };
    xhr.onerror = () => reject(new TypeError("Network error"));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.ontimeout = () => reject(new TypeError("Timed out"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
