// Page inventory: the lock. Whatever a press would do, nothing but a read reaches the app or the
// database: the pages are opened through this small local server, which passes on GET and HEAD and
// refuses the rest, and in the page itself every other request is stopped before it leaves (`stopWrites`).
import { createServer, request } from "node:http";

/**
 * @param {string} target the app's address, "http://localhost:3201"
 * @returns {Promise<{ base: string, refused: string[], close: () => Promise<void> }>}
 */
export async function startLock(target) {
  const to = new URL(target);
  /** @type {string[]} */
  const refused = [];
  const server = createServer((incoming, outgoing) => {
    const method = incoming.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      refused.push(`${method} ${incoming.url ?? ""}`);
      incoming.resume();
      outgoing.writeHead(403, { "content-type": "text/plain" }).end("page inventory: reads only");
      return;
    }
    const onward = request(
      {
        hostname: to.hostname,
        port: to.port,
        path: incoming.url,
        method,
        headers: incoming.headers,
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    );
    onward.on("error", () => outgoing.destroy());
    outgoing.on("close", () => onward.destroy());
    onward.end();
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", () => ready(undefined)));
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  return {
    // The app's own host, so its session cookie (a cookie knows no port) is sent here too.
    base: `${to.protocol}//${to.hostname}:${port}`,
    refused,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

/**
 * Runs in every page before its own scripts: a request that is not a read is noted and never sent. A
 * page's own reports (read marks, timings) are answered as if taken, so it shows no error for them; a
 * session's renewal goes through.
 */
export function stopWrites() {
  /** @type {string[]} */
  const stopped = [];
  Object.defineProperty(window, "__inventoryStopped", { value: stopped });
  const reads = /^(GET|HEAD|OPTIONS)$/i;
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    // The router's look-ahead for every link in sight: no part of this page, and half the server's work.
    if (headers.has("next-router-prefetch")) {
      return Promise.reject(new DOMException("not needed", "AbortError"));
    }
    if (reads.test(method) || url.pathname === "/auth/v1/token") return send(input, init);
    stopped.push(headers.has("next-action") ? "a server action" : `${method} ${url.pathname}`);
    if (url.pathname.startsWith("/api/"))
      return Promise.resolve(new Response(null, { status: 204 }));
    // As a lost connection fails, which the app expects anywhere.
    return Promise.reject(new TypeError("Failed to fetch"));
  };
  const open = XMLHttpRequest.prototype.open;
  /** @type {(this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) => void} */
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (!reads.test(method)) {
      stopped.push(`${method} ${new URL(String(url), location.href).pathname}`);
      throw new TypeError("page inventory: stopped");
    }
    // @ts-expect-error -- the rest is passed on as it came
    return open.call(this, method, url, ...rest);
  };
  navigator.sendBeacon = (url) => {
    stopped.push(`beacon ${new URL(String(url), location.href).pathname}`);
    return true;
  };
}
