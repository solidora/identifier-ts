import {
  createSequenceReader,
  declareSequence,
  type IRandomByteGenerator,
  type ISequenceDeclaration,
  type ISequenceOptions,
} from "@solidora/core";
import { readRandomIdOptions, type Generators } from "./generators.ts";
import { generatorsFor, IdentifierProvider } from "./identifier-provider.ts";
import type {
  ClockedIdentifierKind,
  IdentifierKind,
  IIdentifierProvider,
  ITimestampClock,
  MillisecondOverflowBehavior,
  RandomizedIdentifierKind,
} from "./types.ts";
import {
  assertCallback,
  assertClock,
  assertKind,
  assertOverflowBehavior,
  assertOverflowHasClock,
  assertRandomSource,
  assertReturnsOptions,
} from "./validation.ts";
import { exactWords } from "./words.ts";

declare const drivenState: unique symbol;

/** `asDrivenBy()`'s options before any source is set: not creatable yet. */
export interface IDrivenIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [drivenState]?: "none";
  /**
   * Reads the time from `clock`, once per time-based id: `"timestampSequenceId"` alone, every
   * kind with `withRandomSource()` too.
   * @throws {TypeError} If `clock` has no `timestampNow()` method.
   */
  withClock(clock: ITimestampClock): IClockedDrivenIdentifierOptions;
  /**
   * Draws random words from `source`, little-endian, each id's words in one `generateBytes`
   * call: `"uuid4"`, `"nanoId"` and `"randomId"` alone, every kind with `withClock()` too. The
   * same type as random's and cryptography's `drive.withSource()`. Ids are only as unguessable as `source`.
   * @throws {TypeError} If `source` has no `generateBytes()` method.
   */
  withRandomSource(source: IRandomByteGenerator): IRandomizedDrivenIdentifierOptions;
}

/** `asDrivenBy()`'s options with a clock only: `"timestampSequenceId"`. */
export interface IClockedDrivenIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [drivenState]?: "clocked";
  /** {@inheritDoc IDrivenIdentifierOptions.withClock} */
  withClock(clock: ITimestampClock): IClockedDrivenIdentifierOptions;
  /** {@inheritDoc IDrivenIdentifierOptions.withRandomSource} */
  withRandomSource(source: IRandomByteGenerator): IClockedRandomizedDrivenIdentifierOptions;
  /**
   * What `"uuid7"` and `"ulid"` do once a millisecond holds more ids than their random part
   * counts: `"advance"` (default) moves to the next millisecond, `"throw"` throws a `RangeError`.
   * @throws {TypeError} If `behavior` is neither `"advance"` nor `"throw"`.
   */
  withMillisecondOverflow(behavior: MillisecondOverflowBehavior): IClockedDrivenIdentifierOptions;
}

/** `asDrivenBy()`'s options with a random source only: `"uuid4"`, `"nanoId"` and `"randomId"`. */
export interface IRandomizedDrivenIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [drivenState]?: "randomized";
  /** {@inheritDoc IDrivenIdentifierOptions.withClock} */
  withClock(clock: ITimestampClock): IClockedRandomizedDrivenIdentifierOptions;
  /** {@inheritDoc IDrivenIdentifierOptions.withRandomSource} */
  withRandomSource(source: IRandomByteGenerator): IRandomizedDrivenIdentifierOptions;
}

/** `asDrivenBy()`'s options with a clock and a random source: every kind. */
export interface IClockedRandomizedDrivenIdentifierOptions {
  /** Type-only mark: never set at runtime. */
  readonly [drivenState]?: "clocked randomized";
  /** {@inheritDoc IDrivenIdentifierOptions.withClock} */
  withClock(clock: ITimestampClock): IClockedRandomizedDrivenIdentifierOptions;
  /** {@inheritDoc IDrivenIdentifierOptions.withRandomSource} */
  withRandomSource(source: IRandomByteGenerator): IClockedRandomizedDrivenIdentifierOptions;
  /** {@inheritDoc IClockedDrivenIdentifierOptions.withMillisecondOverflow} */
  withMillisecondOverflow(
    behavior: MillisecondOverflowBehavior,
  ): IClockedRandomizedDrivenIdentifierOptions;
}

declare const declaredKinds: unique symbol;

/** `asArranged()`'s options: `TDeclared` are the kinds declared so far, none at first. */
export interface IArrangedIdentifierOptions<TDeclared extends IdentifierKind = never> {
  /** Type-only mark: never set at runtime. */
  readonly [declaredKinds]?: TDeclared;
  /**
   * Returns `id` for every `kind` id: a one-item sequence that repeats its last value. `id` is
   * taken as is, with no format check. Per kind, the last declaration wins.
   * @throws {TypeError} If `kind` is not a kind of identifier, or `id` is not a string.
   */
  withFixed<K extends IdentifierKind>(
    kind: K,
    id: string,
  ): IArrangedIdentifierOptions<TDeclared | K>;
  /**
   * Returns `ids` in order for `kind` ids, then does what `whenExhausted` says (`"throw"` by
   * default). The array is copied; ids are taken as is, with no format check. Per kind, the last
   * declaration wins.
   * @throws {TypeError} If `kind` is not a kind of identifier, `ids` is not an array of strings,
   * or `options` is invalid.
   * @throws {RangeError} If `ids` is empty and `whenExhausted` is `"cycle"` or `"repeatLast"`.
   */
  withSequence<K extends IdentifierKind>(
    kind: K,
    ids: readonly string[],
    options?: ISequenceOptions,
  ): IArrangedIdentifierOptions<TDeclared | K>;
}

/** Builds an arranged identifier provider offering the declared kinds `TKind`. */
export interface IArrangedIdentifierProviderBuilder<TKind extends IdentifierKind> {
  /** Builds the identifier provider. Each call reads the declared ids from the first again. */
  create(): IIdentifierProvider<TKind>;
}

/** Builds a driven identifier provider offering the kinds `TKind`. */
export interface IDrivenIdentifierProviderBuilder<TKind extends IdentifierKind> {
  /** Builds the identifier provider. Each call starts a provider with its own ordering state. */
  create(): IIdentifierProvider<TKind>;
}

/** Starts building a deterministic identifier provider: pick the mode first. */
export interface IDeterministicIdentifierProviderBuilder {
  /**
   * Returns the ids `arrange` declares, per kind, e.g.
   * `(arrange) => arrange.withFixed("uuid7", "0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80")`. Only the
   * declared kinds are offered, and at least one must be.
   * @throws {TypeError} If `arrange` is not a function, returns something other than the options
   * it was given, or declares nothing.
   */
  asArranged<TDeclared extends IdentifierKind>(
    arrange: (arrange: IArrangedIdentifierOptions) => IArrangedIdentifierOptions<TDeclared>,
  ): [TDeclared] extends [never] ? never : IArrangedIdentifierProviderBuilder<TDeclared>;
  /**
   * Runs the native algorithms on the clock and random source `drive` sets, so the same clock
   * and bytes give the same ids every run, e.g.
   * `(drive) => drive.withClock(clock).withRandomSource(bytes)`: every kind.
   * @throws {TypeError} If `drive` is not a function, returns something other than the options
   * it was given, sets no source, or sets an overflow behavior but no clock.
   */
  asDrivenBy(
    drive: (drive: IDrivenIdentifierOptions) => IClockedRandomizedDrivenIdentifierOptions,
  ): IDrivenIdentifierProviderBuilder<IdentifierKind>;
  /**
   * Runs on the clock `drive` sets alone: `"timestampSequenceId"`.
   * @throws {TypeError} If `drive` is not a function, or returns something other than the
   * options it was given.
   */
  asDrivenBy(
    drive: (drive: IDrivenIdentifierOptions) => IClockedDrivenIdentifierOptions,
  ): IDrivenIdentifierProviderBuilder<ClockedIdentifierKind>;
  /**
   * Runs on the random source `drive` sets alone: `"uuid4"`, `"nanoId"` and `"randomId"`.
   * @throws {TypeError} If `drive` is not a function, or returns something other than the
   * options it was given.
   */
  asDrivenBy(
    drive: (drive: IDrivenIdentifierOptions) => IRandomizedDrivenIdentifierOptions,
  ): IDrivenIdentifierProviderBuilder<RandomizedIdentifierKind>;
}

class DrivenIdentifierOptions {
  clock: ITimestampClock | undefined;
  source: IRandomByteGenerator | undefined;
  overflow: MillisecondOverflowBehavior = "advance";
  overflowSet = false;

  withClock(clock: ITimestampClock): this {
    assertClock(clock);
    this.clock = clock;
    return this;
  }

  withRandomSource(source: IRandomByteGenerator): this {
    assertRandomSource(source);
    this.source = source;
    return this;
  }

  withMillisecondOverflow(behavior: MillisecondOverflowBehavior): this {
    assertOverflowBehavior(behavior);
    this.overflow = behavior;
    this.overflowSet = true;
    return this;
  }
}

class DrivenIdentifierProviderBuilder {
  readonly #clock: ITimestampClock | undefined;
  readonly #source: IRandomByteGenerator | undefined;
  readonly #overflow: MillisecondOverflowBehavior;

  constructor({ clock, source, overflow }: DrivenIdentifierOptions) {
    this.#clock = clock;
    this.#source = source;
    this.#overflow = overflow;
  }

  create(): IIdentifierProvider {
    const source = this.#source;
    return new IdentifierProvider(
      generatorsFor({
        clock: this.#clock,
        words: source && exactWords(source),
        overflow: this.#overflow,
      }),
    ) as IIdentifierProvider;
  }
}

const assertString = (kind: IdentifierKind, id: unknown): void => {
  if (typeof id !== "string") {
    throw new TypeError(`A declared "${kind}" id must be a string, not ${typeof id}`);
  }
};

class ArrangedIdentifierOptions {
  readonly declarations = new Map<IdentifierKind, ISequenceDeclaration<string>>();

  withFixed(kind: IdentifierKind, id: string): this {
    assertKind("withFixed", kind);
    assertString(kind, id);
    this.declarations.set(kind, declareSequence(kind, [id], { whenExhausted: "repeatLast" }));
    return this;
  }

  withSequence(kind: IdentifierKind, ids: readonly string[], options?: ISequenceOptions): this {
    assertKind("withSequence", kind);
    const declaration = declareSequence(kind, ids, options);
    for (const id of declaration.values) assertString(kind, id);
    this.declarations.set(kind, declaration);
    return this;
  }
}

class ArrangedIdentifierProviderBuilder {
  readonly #declarations: ReadonlyMap<IdentifierKind, ISequenceDeclaration<string>>;

  constructor(declarations: ReadonlyMap<IdentifierKind, ISequenceDeclaration<string>>) {
    this.#declarations = declarations;
  }

  create(): IIdentifierProvider {
    const generators: Generators = {};
    for (const [kind, declaration] of this.#declarations) {
      const reader = createSequenceReader(kind, declaration);
      generators[kind] =
        kind === "randomId"
          ? (options) => {
              readRandomIdOptions(options);
              return reader.readNext();
            }
          : () => reader.readNext();
    }
    return new IdentifierProvider(generators) as IIdentifierProvider;
  }
}

const ARRANGED_EXAMPLE = '(arrange) => arrange.withFixed("uuid7", id)';
const DRIVEN_EXAMPLE = "(drive) => drive.withClock(clock).withRandomSource(bytes)";

class DeterministicIdentifierProviderBuilder {
  asArranged(
    arrange: (arrange: ArrangedIdentifierOptions) => unknown,
  ): ArrangedIdentifierProviderBuilder {
    assertCallback("asArranged", arrange, ARRANGED_EXAMPLE);
    const options = new ArrangedIdentifierOptions();
    assertReturnsOptions("asArranged", arrange(options), options, ARRANGED_EXAMPLE);
    if (options.declarations.size === 0) {
      throw new TypeError(
        `asArranged() needs at least one declared kind, e.g. ${ARRANGED_EXAMPLE}`,
      );
    }
    return new ArrangedIdentifierProviderBuilder(new Map(options.declarations));
  }

  asDrivenBy(drive: (drive: DrivenIdentifierOptions) => unknown): DrivenIdentifierProviderBuilder {
    assertCallback("asDrivenBy", drive, DRIVEN_EXAMPLE);
    const options = new DrivenIdentifierOptions();
    assertReturnsOptions("asDrivenBy", drive(options), options, DRIVEN_EXAMPLE);
    if (options.clock === undefined && options.source === undefined) {
      throw new TypeError(
        `asDrivenBy() needs a clock, a random source or both, e.g. ${DRIVEN_EXAMPLE}`,
      );
    }
    assertOverflowHasClock("asDrivenBy", options.overflowSet, options.clock);
    return new DrivenIdentifierProviderBuilder(options);
  }
}

/**
 * Starts building a deterministic identifier provider: `asArranged()` returns declared ids,
 * `asDrivenBy()` runs the native algorithms on a clock and random source you control.
 */
export function createDeterministicIdentifierProvider(): IDeterministicIdentifierProviderBuilder {
  return new DeterministicIdentifierProviderBuilder() as IDeterministicIdentifierProviderBuilder;
}
