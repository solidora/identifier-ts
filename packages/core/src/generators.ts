import type {
  IdentifierKind,
  IRandomIdOptions,
  ITimestampClock,
  MillisecondOverflowBehavior,
} from "./types.ts";
import type { IWordSource } from "./words.ts";

/** Generates one identifier; `options` is only read by `"randomId"`. */
export type Generator = (options?: unknown) => string;

/** The generators of a provider, by kind. */
export type Generators = Partial<Record<IdentifierKind, Generator>>;

const TWO_POW_16 = 2 ** 16;
const TWO_POW_30 = 2 ** 30;
const TWO_POW_32 = 2 ** 32;
const MAX_TIMESTAMP_48 = 2 ** 48 - 1;

const HEX: readonly string[] = Array.from({ length: 256 }, (_, byte) =>
  byte.toString(16).padStart(2, "0"),
);
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const hex16 = (value: number): string => HEX[value >>> 8] + HEX[value & 0xff];
const hex32 = (value: number): string => hex16(value >>> 16) + hex16(value & 0xffff);

/** Encodes the 20 low bits of `value` as 4 Crockford base32 characters. */
const base32x4 = (value: number): string =>
  CROCKFORD[(value >>> 15) & 31] +
  CROCKFORD[(value >>> 10) & 31] +
  CROCKFORD[(value >>> 5) & 31] +
  CROCKFORD[value & 31];

/**
 * Reads the clock once.
 * @throws {RangeError} If it returns no whole number of milliseconds from 0 to `max`.
 */
function readTimestamp(clock: ITimestampClock, kind: IdentifierKind, max: number): number {
  const timestamp = clock.timestampNow();
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > max) {
    throw new RangeError(
      `The clock returned ${String(timestamp)}; a "${kind}" needs a whole number of milliseconds from 0 to ${max}`,
    );
  }
  return timestamp;
}

/**
 * A random part of `a` (`aBits` bits), `b` and `c` (32 bits each, `b` holding `bBits`), with
 * the millisecond it belongs to. Within one millisecond it only grows, by a random step.
 */
interface IMonotonicState {
  timestamp: number;
  a: number;
  b: number;
  c: number;
}

/**
 * Makes the next state of a sortable kind from 3 words: a new millisecond takes a fresh random
 * part, the same millisecond (or a clock gone back) adds a random step of 1 to 2^32 from the
 * third word. An overflow of the random part advances the millisecond, or throws.
 */
function monotonic(
  kind: "uuid7" | "ulid",
  clock: ITimestampClock,
  words: IWordSource,
  overflow: MillisecondOverflowBehavior,
  aLimit: number,
  bLimit: number,
): (fresh: (state: IMonotonicState, buffer: Uint32Array) => void) => IMonotonicState {
  const state: IMonotonicState = { timestamp: -1, a: 0, b: 0, c: 0 };
  const buffer = new Uint32Array(3);
  return (fresh) => {
    const now = readTimestamp(clock, kind, MAX_TIMESTAMP_48);
    words.fill(buffer, 3);
    if (now > state.timestamp) {
      state.timestamp = now;
      fresh(state, buffer);
    } else if (!grow(state, buffer[2] + 1, aLimit, bLimit)) {
      assertCanAdvance(kind, state.timestamp, overflow);
      state.timestamp++;
      fresh(state, buffer);
    }
    return state;
  };
}

/**
 * Adds `step` to the random part, carrying from `c` into `b` and `a`. Returns `false`, leaving
 * the state as it was, when `a` would reach `aLimit`.
 */
function grow(state: IMonotonicState, step: number, aLimit: number, bLimit: number): boolean {
  let { a, b, c } = state;
  c += step;
  if (c >= TWO_POW_32) {
    c -= TWO_POW_32;
    b = (b + 1) % bLimit;
    if (b === 0) a++;
  }
  if (a === aLimit) return false;
  state.a = a;
  state.b = b;
  state.c = c;
  return true;
}

/** @throws {RangeError} If a full millisecond must not, or cannot, move to the next one. */
function assertCanAdvance(
  kind: IdentifierKind,
  timestamp: number,
  overflow: MillisecondOverflowBehavior,
): void {
  if (overflow === "throw") {
    throw new RangeError(
      `Millisecond ${timestamp} holds no more "${kind}" ids; withMillisecondOverflow("advance") moves to the next millisecond`,
    );
  }
  if (timestamp === MAX_TIMESTAMP_48) {
    throw new RangeError(
      `Millisecond ${timestamp} holds no more "${kind}" ids, and it is the last one a "${kind}" can hold`,
    );
  }
}

/** `"uuid7"`: 48-bit milliseconds, version 7, 12 + 62 random bits (`a`, `b` 30 bits, `c`). */
export function uuid7Generator(
  clock: ITimestampClock,
  words: IWordSource,
  overflow: MillisecondOverflowBehavior,
): Generator {
  const next = monotonic("uuid7", clock, words, overflow, 2 ** 12, TWO_POW_30);
  const fresh = (state: IMonotonicState, buffer: Uint32Array): void => {
    state.a = buffer[0] >>> 20;
    state.b = buffer[1] >>> 2;
    state.c = buffer[2];
  };
  return () => {
    const { timestamp, a, b, c } = next(fresh);
    return (
      `${hex32(Math.floor(timestamp / TWO_POW_16))}-${hex16(timestamp % TWO_POW_16)}-` +
      `${hex16(0x7000 | a)}-${hex16(0x8000 | (b >>> 16))}-${hex16(b & 0xffff)}${hex32(c)}`
    );
  };
}

/** `"ulid"`: 48-bit milliseconds then 16 + 32 + 32 random bits, in Crockford base32. */
export function ulidGenerator(
  clock: ITimestampClock,
  words: IWordSource,
  overflow: MillisecondOverflowBehavior,
): Generator {
  const next = monotonic("ulid", clock, words, overflow, TWO_POW_16, TWO_POW_32);
  const fresh = (state: IMonotonicState, buffer: Uint32Array): void => {
    state.a = buffer[0] >>> 16;
    state.b = buffer[1];
    state.c = buffer[2];
  };
  return () => {
    const { timestamp, a, b, c } = next(fresh);
    const high = Math.floor(timestamp / TWO_POW_30);
    const low = timestamp % TWO_POW_30;
    return (
      base32x4(high) +
      CROCKFORD[low >>> 25] +
      CROCKFORD[(low >>> 20) & 31] +
      base32x4(low) +
      base32x4((a << 4) | (b >>> 28)) +
      base32x4(b >>> 8) +
      base32x4(((b & 0xff) << 12) | (c >>> 20)) +
      base32x4(c)
    );
  };
}

/** `"uuid4"`: 4 words, version 4 and variant bits set. */
export function uuid4Generator(words: IWordSource): Generator {
  const buffer = new Uint32Array(4);
  return () => {
    words.fill(buffer, 4);
    const second = buffer[1];
    const third = buffer[2];
    return (
      `${hex32(buffer[0])}-${hex16(second >>> 16)}-${hex16(0x4000 | (second & 0x0fff))}-` +
      `${hex16(0x8000 | ((third >>> 16) & 0x3fff))}-${hex16(third & 0xffff)}${hex32(buffer[3])}`
    );
  };
}

/** `"timestampSequenceId"`: 16-digit milliseconds, `-`, 16-digit counter within it. */
export function timestampSequenceIdGenerator(clock: ITimestampClock): Generator {
  let timestamp = -1;
  let counter = 0;
  return () => {
    const now = readTimestamp(clock, "timestampSequenceId", Number.MAX_SAFE_INTEGER);
    if (now > timestamp) {
      timestamp = now;
      counter = 0;
    } else {
      counter++;
    }
    return `${String(timestamp).padStart(16, "0")}-${String(counter).padStart(16, "0")}`;
  };
}

/** The alphabet of a `"nanoId"`, and the default one of a `"randomId"`. */
const URL_SAFE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const NANO_ID_LENGTH = 21;
/** How many ids a batch makes when words may be drawn ahead: 48 use every byte of 252 words. */
const NANO_ID_BATCH = 48;

const URL_SAFE_CODES = Uint8Array.from(URL_SAFE_ALPHABET, (character) => character.charCodeAt(0));

/**
 * `"nanoId"`: one byte per character, `byte & 63`, 4 per word from the lowest byte up. An id alone
 * takes 6 words; a source that may be drawn ahead makes 48 ids from 252 words at once.
 */
export function nanoIdGenerator(words: IWordSource): Generator {
  const size = NANO_ID_LENGTH * (words.drawsAhead ? NANO_ID_BATCH : 1);
  // Allocated by the first id, so a provider that makes no "nanoId" stays cheap to create.
  let buffer: Uint32Array | undefined;
  const codes: number[] = [];
  let batch = "";
  let next = size;
  return () => {
    if (next === size) {
      buffer ??= new Uint32Array(Math.ceil(size / 4));
      words.fill(buffer, buffer.length);
      for (let index = 0; index < size; index++) {
        codes[index] = URL_SAFE_CODES[(buffer[index >>> 2] >>> ((index & 3) << 3)) & 63];
      }
      batch = String.fromCharCode(...codes);
      next = 0;
    }
    const start = next;
    next += NANO_ID_LENGTH;
    return batch.slice(start, next);
  };
}

const DEFAULT_LENGTH = 21;

/** An alphabet ready to draw from: its characters, and the words a draw keeps. */
interface IAlphabet {
  readonly characters: readonly string[];
  /** Words from this limit on are drawn again, so `% size` never favors a character. */
  readonly limit: number;
}

/** @throws {RangeError} If `alphabet` has fewer than 2 characters, or one twice. */
function parseAlphabet(alphabet: string): IAlphabet {
  const characters = Array.from(alphabet);
  if (characters.length < 2 || new Set(characters).size !== characters.length) {
    throw new RangeError(
      `alphabet needs at least 2 characters, all different, not ${JSON.stringify(alphabet)}`,
    );
  }
  return { characters, limit: TWO_POW_32 - (TWO_POW_32 % characters.length) };
}

const defaultAlphabet = parseAlphabet(URL_SAFE_ALPHABET);

/**
 * Validates `"randomId"` options.
 * @throws {TypeError} If `options` is not an object, or an option has the wrong type.
 * @throws {RangeError} If `length` is not a safe integer of at least 1, or `alphabet` has fewer
 * than 2 characters or one twice.
 */
export function readRandomIdOptions(
  options: unknown,
  parse: (alphabet: string) => IAlphabet = parseAlphabet,
): { length: number; alphabet: IAlphabet } {
  if (options === undefined) return { length: DEFAULT_LENGTH, alphabet: defaultAlphabet };
  if (typeof options !== "object" || options === null) {
    throw new TypeError(
      `"randomId" options must be an object, not ${options === null ? "null" : typeof options}`,
    );
  }
  const { length, alphabet } = options as IRandomIdOptions;
  return { length: readLength(length), alphabet: readAlphabet(alphabet, parse) };
}

/** @throws {TypeError | RangeError} If `length` is set but not a safe integer of at least 1. */
function readLength(length: unknown): number {
  if (length === undefined) return DEFAULT_LENGTH;
  if (typeof length !== "number") {
    throw new TypeError(`length must be a number, not ${typeof length}`);
  }
  if (!Number.isSafeInteger(length) || length < 1) {
    throw new RangeError(`length must be a safe integer of at least 1, not ${length}`);
  }
  return length;
}

/** @throws {TypeError | RangeError} If `alphabet` is set but not a valid alphabet. */
function readAlphabet(alphabet: unknown, parse: (alphabet: string) => IAlphabet): IAlphabet {
  if (alphabet === undefined) return defaultAlphabet;
  if (typeof alphabet !== "string") {
    throw new TypeError(`alphabet must be a string, not ${typeof alphabet}`);
  }
  return parse(alphabet);
}

/**
 * `"randomId"`: one word per character, `word % size`; a word past the alphabet's limit is drawn
 * again, so only an alphabet whose size is not a power of two ever reads more words.
 */
export function randomIdGenerator(words: IWordSource): Generator {
  let lastAlphabet = URL_SAFE_ALPHABET;
  let lastParsed = defaultAlphabet;
  const cachedParse = (alphabet: string): IAlphabet => {
    if (alphabet !== lastAlphabet) {
      lastParsed = parseAlphabet(alphabet);
      lastAlphabet = alphabet;
    }
    return lastParsed;
  };
  let buffer = new Uint32Array(DEFAULT_LENGTH);
  const redraw = new Uint32Array(1);
  return (options) => {
    const { length, alphabet } = readRandomIdOptions(options, cachedParse);
    const { characters, limit } = alphabet;
    const size = characters.length;
    if (buffer.length < length) buffer = new Uint32Array(length);
    words.fill(buffer, length);
    let id = "";
    for (let index = 0; index < length; index++) {
      let word = buffer[index];
      while (word >= limit) {
        words.fill(redraw, 1);
        word = redraw[0];
      }
      id += characters[word % size];
    }
    return id;
  };
}
