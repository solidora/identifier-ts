import type { IRandomByteGenerator } from "@solidora/core";
import type { IdentifierKind, ITimestampClock, MillisecondOverflowBehavior } from "./types.ts";

/** Every kind, in documentation order. */
export const identifierKinds: readonly IdentifierKind[] = Object.freeze([
  "uuid7",
  "uuid4",
  "ulid",
  "nanoId",
  "randomId",
  "timestampSequenceId",
]);

const describe = (value: unknown): string =>
  typeof value === "string" ? JSON.stringify(value) : String(value);

/** Lists kinds for an error text: `"uuid4" and "randomId"`. */
export function listKinds(kinds: readonly string[]): string {
  const quoted = kinds.map((kind) => `"${kind}"`);
  return quoted.length === 1
    ? quoted[0]
    : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
}

/** @throws {TypeError} If `kind` is not a kind of identifier. */
export function assertKind(method: string, kind: unknown): asserts kind is IdentifierKind {
  if (!identifierKinds.includes(kind as IdentifierKind)) {
    throw new TypeError(
      `${method}() takes a kind of identifier: ${listKinds(identifierKinds)}, not ${describe(kind)}`,
    );
  }
}

/** @throws {TypeError} If `clock` has no `timestampNow()` method. */
export function assertClock(clock: unknown): asserts clock is ITimestampClock {
  if (typeof (clock as Partial<ITimestampClock> | null)?.timestampNow !== "function") {
    throw new TypeError(
      "withClock() takes a clock: an object with timestampNow(), e.g. a @solidora/time provider's clock",
    );
  }
}

/** @throws {TypeError} If `source` has no `generateBytes()` method. */
export function assertRandomSource(source: unknown): asserts source is IRandomByteGenerator {
  if (typeof (source as Partial<IRandomByteGenerator> | null)?.generateBytes !== "function") {
    throw new TypeError(
      "withRandomSource() takes a byte source: an object with generateBytes({ length })",
    );
  }
}

/** @throws {TypeError} If `behavior` is not a millisecond overflow behavior. */
export function assertOverflowBehavior(
  behavior: unknown,
): asserts behavior is MillisecondOverflowBehavior {
  if (behavior !== "advance" && behavior !== "throw") {
    throw new TypeError(
      `withMillisecondOverflow() takes "advance" or "throw", not ${describe(behavior)}`,
    );
  }
}

/** @throws {TypeError} If `configure` is not a function. */
export function assertCallback(mode: string, configure: unknown, example: string): void {
  if (typeof configure !== "function") {
    throw new TypeError(`${mode}() takes a function, e.g. ${example}`);
  }
}

/** @throws {TypeError} If a mode's function returned something other than the options it got. */
export function assertReturnsOptions(
  mode: string,
  returned: unknown,
  options: object,
  example: string,
): void {
  if (returned !== options) {
    throw new TypeError(
      `${mode}() needs its function to return what it was given, e.g. ${example}`,
    );
  }
}

/** @throws {TypeError} If `withMillisecondOverflow()` was called without `withClock()`. */
export function assertOverflowHasClock(
  mode: string,
  overflowSet: boolean,
  clock: ITimestampClock | undefined,
): void {
  if (overflowSet && clock === undefined) {
    throw new TypeError(
      `${mode}(): withMillisecondOverflow() applies to "uuid7" and "ulid", which need withClock() too`,
    );
  }
}
