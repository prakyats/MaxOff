# perf-cold-start (19 Dec 2026): measurements only, not for release as is

**Ask (advisor, owner-approved 1101 work):** does the 33 MB Worker cause the 1101s and the 1–4 s cold answers? Measure a server-side Sentry trim (unused integrations, the meriyah/esquery parsers) and whether `next/og`'s wasm is on the request path. Bundle before/after and local cold timing; no behaviour change; findings first.

## Method (local, reproducible)
- `pnpm build:worker` with the public env inlined (dummy local Supabase values and a dummy DSN, so Sentry initialises as in production), then `wrangler dev --env staging` (Miniflare/workerd) per run.
- **True cold:** readiness is probed with a static asset (`/manifest.webmanifest`, served from assets without the Worker), then the first `/login` is timed (curl `time_total`), then three warm `/login`s. (`/robots.txt` is an app route, so it boots the server: an early round that used it timed the second request.) Builds are swapped between runs (interleaved A/B).
- CPU profiles of the true-cold request through wrangler's inspector (Profiler, 200 µs sampling), attributed to packages with the bundle's own source map (the dry-run bundle served with `no_bundle`, so lines match).
- `wrangler check startup` for the global scope (module evaluation) alone.

## Findings
1. **The global scope is not the problem.** `wrangler check startup`: about 36 ms of CPU (the rest of its 572 ms window is idle), against Cloudflare's 1 s startup limit. The 33.1 MB bundle mostly evaluates lazily (Turbopack module factories).
2. **The cold cost is the first request booting the Next server:** true-cold first `/login` 1.02–1.30 s locally (base, 5 runs: 1.20, 1.22, 1.18, 1.30, 1.02) against 0.04–0.06 s warm, about 25×. Cloudflare's CPUs are slower than this machine, which fits the 1–4 s seen on staging. A 1101 can follow if that boot throws (the entry report on `obs-1101` will now show it, when Sentry is up).
3. **Where the cold CPU goes** (one true-cold `/login`, 846 ms of CPU, by self time): Next.js 225 ms, Turbopack's module runtime (`build-base.ts`, module instantiation) 194 ms, unmapped (compile/eval of large chunks) 188 ms, the app's own `src` ~10 ms self (110 ms inclusive), **all of Sentry ≈ 70 ms** (node-core 28, core 25, server-utils 9, node 7.5). Sentry's inclusive numbers (≈ 130–200 ms) are inflated: its OpenTelemetry context wraps Next's own request handling.
4. **`tracesSampleRate: 0` turns the performance auto-instrumentations on** (Sentry's `hasSpansEnabled` is `!= null`, so 0 counts as on: ~27 OpenTelemetry integrations — Express, Prisma, Mongo, Redis, OpenAI… — are set up per isolate). Removing it on the server (this branch, `core/observability/server.ts`) cuts Sentry's `init` + `setupOnce` from ≈ 23 ms to ≈ 8 ms CPU, but **the whole cold request shows no measurable change**: interleaved true-cold base 1.20 s median vs 1.10 s (ranges overlap: 1.02–1.30 vs 1.02–1.27); CPU 595/782/846 ms vs 719/572 ms. Bundle size unchanged (33,104,496 vs 33,104,581 bytes): the integrations are imported statically either way.
5. **meriyah + esquery (~1 MB)** are vendored in `@sentry/server-utils` for its "orchestrion" code transformer (tracing via diagnostics-channel injection), three copies (server function and middleware bundles). They are imported statically by `@sentry/node`, never run here, and cost no measurable CPU on a cold request (Sentry's server-utils total 9 ms self). Removing them needs a resolver alias to an empty module: risky, for size only.
6. **`next/og`'s wasm is not on the request path.** The bundle declares `resvg.wasm` (1.4 MB) and `yoga.wasm` (72 KB) as modules, but initialises them only inside `externalImport("next/dist/compiled/@vercel/og/index.node.js")`, which only a route importing `next/og` triggers; MaxOff has none.

## What would actually move cold starts (ideas, unmeasured here)
- Less server code on the first request's path (what `/login`, the proxy and the shared layout import at module level), since Next + module instantiation dominate.
- Fewer cold isolates: the every-minute cron (`WORKER_SELF_REFERENCE`) keeps only the isolate where it runs warm; real users in India hit others. Measure the share of `Server-Timing: isolate n=1` answers in production first (real-phone timing).
- Re-measure on Cloudflare itself (staging preview, `perf-probe` with the isolate field) before deciding anything: local CPUs differ.

## State
Advisor (19 Dec): no Sentry trim release. This write-up ships with `obs-1101` (docs only); the code change stays on the local branch `perf-cold-start` as a record. Follow-up: IDEAS "Cold starts: measure the share of isolate n=1 answers in production first".
