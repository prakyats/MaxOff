import { Md5 } from "./md5";

/** A file's MD5, or null when it can no longer be read. */
export type HashFile = (file: Blob) => Promise<string | null>;

const SLICE = 8 * 1024 * 1024;

/**
 * Hashes files off the page's thread (review 3, B5): a small pool of workers (`md5-worker.ts`), each
 * reading its file in 8 MiB slices; where the browser has no worker, the same reading on the page,
 * yielding between slices. Made once per page, on its first file.
 */
export function createFileHasher(workers = 2): HashFile {
  const pool: Worker[] = [];
  let next = 0;
  let id = 0;
  const waiting = new Map<number, (md5: string | null) => void>();

  function worker(): Worker | null {
    if (typeof Worker === "undefined") return null;
    if (pool.length < workers) {
      try {
        const made = new Worker(new URL("./md5-worker.ts", import.meta.url), { type: "module" });
        made.onmessage = (event: MessageEvent<{ id: number; md5: string | null }>) => {
          waiting.get(event.data.id)?.(event.data.md5);
          waiting.delete(event.data.id);
        };
        pool.push(made);
      } catch {
        if (pool.length === 0) return null;
      }
    }
    const chosen = pool[next % pool.length] ?? null;
    next += 1;
    return chosen;
  }

  return (file) => {
    const chosen = worker();
    if (!chosen) return onThePage(file);
    id += 1;
    const ask = id;
    return new Promise((resolve) => {
      waiting.set(ask, resolve);
      chosen.postMessage({ id: ask, file });
    });
  };
}

async function onThePage(file: Blob): Promise<string | null> {
  try {
    const md5 = new Md5();
    for (let at = 0; at < file.size; at += SLICE) {
      md5.update(new Uint8Array(await file.slice(at, at + SLICE).arrayBuffer()));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return md5.hex();
  } catch {
    return null;
  }
}
