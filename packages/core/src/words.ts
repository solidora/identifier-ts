import type { IRandomByteGenerator } from "@solidora/core";
import type { IRandomManyNumberGenerator } from "@solidora/random";

/** Where generators take their random 32-bit words from. */
export interface IWordSource {
  /** Whether words may be drawn ahead of the ids that use them: never from a caller's source. */
  readonly drawsAhead: boolean;
  /** Writes `count` random 32-bit words into `target` from index 0. */
  fill(target: Uint32Array, count: number): void;
}

/** How many words the native pool draws at once: one draw costs far more than its words. */
const POOL_WORDS = 256;
const POOL_RANGE = {
  atLeast: 0,
  atMost: 2 ** 32 - 1,
  as: "whole",
  count: POOL_WORDS,
} as const;

/** Words from `random`, drawn in batches of 256 into a pool: for the native mode only. */
export function pooledWords(random: IRandomManyNumberGenerator): IWordSource {
  let pool: number[] = [];
  let next = 0;
  return {
    drawsAhead: true,
    fill(target, count) {
      for (let index = 0; index < count; index++) {
        if (next === pool.length) {
          pool = random.generateMany(POOL_RANGE);
          next = 0;
        }
        target[index] = pool[next++];
      }
    },
  };
}

/**
 * Words from `source`, little-endian, each id's words in one `generateBytes` call: no pooling,
 * so a byte source shared with other code is never read ahead.
 * @throws {TypeError} If `generateBytes` returns anything other than the bytes asked for.
 */
export function exactWords(source: IRandomByteGenerator): IWordSource {
  return {
    drawsAhead: false,
    fill(target, count) {
      const bytes = generateExactly(source, count * 4);
      for (let index = 0, offset = 0; index < count; index++, offset += 4) {
        target[index] =
          (bytes[offset] |
            (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) |
            (bytes[offset + 3] << 24)) >>>
          0;
      }
    },
  };
}

/** @throws {TypeError} If `generateBytes` returns anything other than the `length` bytes asked for. */
function generateExactly(source: IRandomByteGenerator, length: number): Uint8Array {
  const bytes: unknown = source.generateBytes({ length });
  if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
    throw new TypeError(
      `The random source must return a Uint8Array of the ${length} bytes asked for`,
    );
  }
  return bytes;
}
