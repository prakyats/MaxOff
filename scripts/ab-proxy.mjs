#!/usr/bin/env node
// A pass-through proxy that adds a fixed delay to every request and logs it: the CI speed A/B's
// stand-in for the distance between the app and its database (`speed-ab` in
// .github/workflows/ci.yml; the same-machine A/B's "+150 ms logging proxy"). Each build under test
// gets its own proxy in front of the same local Supabase, so both pay the same latency per
// database call and each proxy's log is exactly the reads that build made.
//
//   node scripts/ab-proxy.mjs --port 8101 --upstream http://127.0.0.1:54321 [--delay 150] [--log reads.log]
//   (or AB_PROXY_PORT, AB_PROXY_UPSTREAM, AB_PROXY_DELAY_MS, AB_PROXY_LOG; scripts/lib/speed-ab.mjs)
//
// Every request waits `--delay` ms, is logged as one `METHOD /path?query` line (appended at once,
// so the log can be emptied between phases with `: > reads.log`), and is then piped to the
// upstream and its answer piped back as it arrives (a streamed answer stays streamed). The one
// path it answers itself, unlogged and undelayed: `GET /__ab-proxy/health`. WebSocket upgrades are
// refused: the server reads over HTTP only, and the probe never opens a browser.
import { appendFileSync } from "node:fs";
import http from "node:http";

import { abProxyOptions } from "./lib/speed-ab.mjs";

const { port, upstream, delayMs, log } = abProxyOptions(process.argv.slice(2), process.env);
const agent = new http.Agent({ keepAlive: true });

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/__ab-proxy/health") {
    res.writeHead(200, { "content-type": "text/plain" }).end("ok");
    return;
  }
  if (log) appendFileSync(log, `${req.method} ${req.url}\n`);
  setTimeout(() => {
    const forward = http.request(
      {
        protocol: upstream.protocol,
        hostname: upstream.hostname,
        port: upstream.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: upstream.host },
        agent,
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    forward.on("error", (error) => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(`ab-proxy: ${error.message}`);
    });
    req.pipe(forward);
  }, delayMs);
});
server.on("upgrade", (_req, socket) => socket.destroy());
server.listen(port, "127.0.0.1", () => {
  process.stdout.write(
    `ab-proxy: 127.0.0.1:${port} → ${upstream.origin}, +${delayMs} ms${log ? `, log ${log}` : ""}\n`,
  );
});
