import { createHmac } from "node:crypto";

import { wallClock } from "./run-state";

/**
 * What an authenticator app shows for a key (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), for the
 * specs that sign in with two-step sign-in on (`two-step.spec.ts`). The key as MaxOff shows it: base32,
 * with or without its spaces.
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function bytesOf(key: string): Buffer {
  const bits = [...key.replace(/\s/g, "").toUpperCase()]
    .map((char) => {
      const value = ALPHABET.indexOf(char);
      if (value < 0) throw new Error("not an authenticator key");
      return value.toString(2).padStart(5, "0");
    })
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function codeFrom(key: string, at: Date = wallClock()): string {
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const hash = createHmac("sha1", bytesOf(key)).update(step).digest();
  const offset = (hash.at(-1) ?? 0) & 0xf;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** A code the app does not show now, nor a moment before or after. */
export function wrongCodeFor(key: string): string {
  const now = wallClock().getTime();
  const right = [-60_000, -30_000, 0, 30_000, 60_000].map((ms) =>
    codeFrom(key, new Date(now + ms)),
  );
  return ["000000", "111111", "222222", "333333", "444444", "555555"].find(
    (code) => !right.includes(code),
  ) as string;
}
