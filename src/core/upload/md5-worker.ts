/**
 * The upload page's MD5 worker (review 3, B5): reads a file in slices, straight from the disk and on
 * its own thread, so a large file's checksum never holds back the network or the page, and a
 * resumed upload never waits for the part Google already has to be read back. Memory stays at one
 * slice. Answers `{ id, md5 }`, or `md5: null` when the file can no longer be read.
 */
import { Md5 } from "./md5";

const SLICE = 8 * 1024 * 1024;

type Ask = { id: number; file: Blob };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<Ask>) => void) | null;
  postMessage: (answer: { id: number; md5: string | null }) => void;
};

scope.onmessage = (event) => {
  const { id, file } = event.data;
  void (async () => {
    try {
      const md5 = new Md5();
      for (let at = 0; at < file.size; at += SLICE) {
        md5.update(new Uint8Array(await file.slice(at, at + SLICE).arrayBuffer()));
      }
      scope.postMessage({ id, md5: md5.hex() });
    } catch {
      scope.postMessage({ id, md5: null });
    }
  })();
};
