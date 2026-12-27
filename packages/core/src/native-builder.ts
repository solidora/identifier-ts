import { createRandomProvider } from "@solidora/random";
import { generatorsFor, IdentifierProvider } from "./identifier-provider.ts";
import type {
  IdentifierKind,
  IIdentifierProvider,
  ITimestampClock,
  MillisecondOverflowBehavior,
  RandomizedIdentifierKind,
} from "./types.ts";
import {
  assertCallback,
  assertClock,
  assertOverflowBehavior,
  assertOverflowHasClock,
  assertReturnsOptions,
} from "./validation.ts";
import { pooledWords } from "./words.ts";

declare const nativeState: unique symbol;

/**
 * `asNative()`'s options, before `withClock()`: randomness is always `crypto.getRandomValues`,
 * so `"uuid4"`, `"nanoId"` and `"randomId"` are offered.
 */
export interface INativeIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [nativeState]?: "none";
  /**
   * Reads the time from `clock`, once per time-based id, which offers every kind.
   * @throws {TypeError} If `clock` has no `timestampNow()` method.
   */
  withClock(clock: ITimestampClock): IClockedNativeIdentifierOptions;
}

/** `asNative()`'s options once `withClock()` was called: every kind is offered. */
export interface IClockedNativeIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [nativeState]?: "clocked";
  /**
   * Reads the time from `clock` instead: the last call wins.
   * @throws {TypeError} If `clock` has no `timestampNow()` method.
   */
  withClock(clock: ITimestampClock): IClockedNativeIdentifierOptions;
  /**
   * What `"uuid7"` and `"ulid"` do once a millisecond holds more ids than their random part
   * counts: `"advance"` (default) moves to the next millisecond, `"throw"` throws a `RangeError`.
   * @throws {TypeError} If `behavior` is neither `"advance"` nor `"throw"`.
   */
  withMillisecondOverflow(behavior: MillisecondOverflowBehavior): IClockedNativeIdentifierOptions;
}

/** Builds a native identifier provider offering the kinds `TKind`. */
export interface INativeIdentifierProviderBuilder<TKind extends IdentifierKind> {
  /**
   * Builds the identifier provider. Each call starts a provider with its own ordering state.
   * @throws {TypeError} If the runtime lacks `crypto.getRandomValues`.
   */
  create(): IIdentifierProvider<TKind>;
}

/** Starts building a native identifier provider: pick the mode first. */
export interface IIdentifierProviderBuilder {
  /**
   * Generates from `crypto.getRandomValues`, with no clock: `"uuid4"`, `"nanoId"` and `"randomId"`.
   */
  asNative(): INativeIdentifierProviderBuilder<RandomizedIdentifierKind>;
  /**
   * Generates from `crypto.getRandomValues` and the clock `configure` sets: every kind, e.g.
   * `(native) => native.withClock(clock)`.
   * @throws {TypeError} If `configure` is not a function, returns something other than the
   * options it was given, or sets an overflow behavior but no clock.
   */
  asNative(
    configure: (native: INativeIdentifierOptions) => IClockedNativeIdentifierOptions,
  ): INativeIdentifierProviderBuilder<IdentifierKind>;
  /**
   * Generates from `crypto.getRandomValues`, with no clock: `"uuid4"`, `"nanoId"` and `"randomId"`.
   * @throws {TypeError} If `configure` is not a function, or returns something other than the
   * options it was given.
   */
  asNative(
    configure: (native: INativeIdentifierOptions) => INativeIdentifierOptions,
  ): INativeIdentifierProviderBuilder<RandomizedIdentifierKind>;
}

class NativeIdentifierOptions {
  clock: ITimestampClock | undefined;
  overflow: MillisecondOverflowBehavior = "advance";
  overflowSet = false;

  withClock(clock: ITimestampClock): this {
    assertClock(clock);
    this.clock = clock;
    return this;
  }

  withMillisecondOverflow(behavior: MillisecondOverflowBehavior): this {
    assertOverflowBehavior(behavior);
    this.overflow = behavior;
    this.overflowSet = true;
    return this;
  }
}

class NativeIdentifierProviderBuilder {
  readonly #clock: ITimestampClock | undefined;
  readonly #overflow: MillisecondOverflowBehavior;

  constructor({ clock, overflow }: NativeIdentifierOptions) {
    this.#clock = clock;
    this.#overflow = overflow;
  }

  create(): IIdentifierProvider {
    const random = createRandomProvider().asNative().conformTo("secure").create();
    return new IdentifierProvider(
      generatorsFor({
        clock: this.#clock,
        words: pooledWords(random),
        overflow: this.#overflow,
      }),
    ) as IIdentifierProvider;
  }
}

const NATIVE_EXAMPLE = "(native) => native.withClock(clock)";

class IdentifierProviderBuilder {
  asNative(
    configure?: (native: NativeIdentifierOptions) => unknown,
  ): NativeIdentifierProviderBuilder {
    const options = new NativeIdentifierOptions();
    if (configure !== undefined) {
      assertCallback("asNative", configure, NATIVE_EXAMPLE);
      assertReturnsOptions("asNative", configure(options), options, NATIVE_EXAMPLE);
      assertOverflowHasClock("asNative", options.overflowSet, options.clock);
    }
    return new NativeIdentifierProviderBuilder(options);
  }
}

/**
 * Starts building a native identifier provider: `asNative()` generates `"uuid4"`, `"nanoId"` and
 * `"randomId"` from `crypto.getRandomValues`, `asNative((native) => native.withClock(clock))`
 * every kind.
 */
export function createIdentifierProvider(): IIdentifierProviderBuilder {
  return new IdentifierProviderBuilder() as IIdentifierProviderBuilder;
}
