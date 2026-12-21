/** Test helpers: controllable clocks and byte sources, and reference encodings in plain bigint. */
import type { IRandomByteGenerator, ITimestampClock } from "../src/deterministic.ts";

/** A clock returning `now`, which a test moves by assigning it. */
export function manualClock(start = 1_734_815_980_000): ITimestampClock & { now: number } {
  return {
    now: start,
    timestampNow() {
      return this.now;
    },
  };
}

/** A source returning `draws` in order, recording each requested length. */
export function replaying(...draws: number[][]): IRandomByteGenerator & { lengths: number[] } {
  const lengths: number[] = [];
  return {
    lengths,
    generateBytes({ length }) {
      lengths.push(length);
      const draw = draws.shift();
      if (draw === undefined) throw new Error("no draw left");
      return Uint8Array.from(draw);
    },
  };
}

/** A source counting 0, 1, 2, … across calls, recording each requested length. */
export function countingSource(): IRandomByteGenerator & { lengths: number[] } {
  let next = 0;
  const lengths: number[] = [];
  return {
    lengths,
    generateBytes({ length }) {
      lengths.push(length);
      return Uint8Array.from({ length }, () => next++ & 0xff);
    },
  };
}

/** The little-endian bytes of `words`, as a byte source returns them for one id. */
export const bytesOf = (...words: number[]): number[] =>
  words.flatMap((word) => [word & 0xff, (word >>> 8) & 0xff, (word >>> 16) & 0xff, word >>> 24]);

/** A UUID's 128 bits, read from its text. */
export const uuidBits = (uuid: string): bigint => BigInt(`0x${uuid.replaceAll("-", "")}`);

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A ULID's 130 bits (top 2 always 0), read from its text. */
export const ulidBits = (ulid: string): bigint =>
  ulid.split("").reduce((bits, character) => bits * 32n + BigInt(CROCKFORD.indexOf(character)), 0n);
