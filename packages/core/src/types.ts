declare const identifierBrand: unique symbol;
declare const offeredKinds: unique symbol;

/** A string with a type-only brand: works anywhere a string does, and costs nothing at runtime. */
type Branded<TTag extends string> = string & { readonly [identifierBrand]: TTag };

/** A UUID (RFC 9562), lowercase, e.g. `0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80`. */
export type Uuid = Branded<"Uuid">;

/** A ULID: 26 uppercase Crockford base32 characters, e.g. `01HZX3Q8K4M2N7P9R5T6V8W0YZ`. */
export type Ulid = Branded<"Ulid">;

/** A Nano ID: 21 characters from `A-Z`, `a-z`, `0-9`, `_` and `-`, e.g. `V1StGXR8_Z5jdHi6B-myT`. */
export type NanoId = Branded<"NanoId">;

/** A random string id: `length` characters drawn from `alphabet`. */
export type RandomId = Branded<"RandomId">;

/**
 * A timestamp sequence id: 16-digit milliseconds, `-`, 16-digit counter within that millisecond,
 * e.g. `0001734815980000-0000000000000000`. Both parts are zero-padded, so string order is
 * creation order. Unique within one provider only.
 */
export type TimestampSequenceId = Branded<"TimestampSequenceId">;

/** Options of a `"randomId"`. */
export interface IRandomIdOptions {
  /** How many characters: a safe integer of at least 1. Default 21. */
  readonly length?: number;
  /**
   * The characters to draw from, each with the same chances: at least 2, all different.
   * Default the 64 URL-safe characters `A-Z`, `a-z`, `0-9`, `_` and `-`.
   */
  readonly alphabet?: string;
}

/** Each kind of identifier: the id it returns and the options `generate` takes for it. */
export interface IdentifierKinds {
  /** UUID version 7: Unix milliseconds and random bits, sortable. Reveals its creation time. */
  uuid7: { id: Uuid; options: [] };
  /** UUID version 4: 122 random bits, not sortable, reveals nothing. */
  uuid4: { id: Uuid; options: [] };
  /** ULID: milliseconds and 80 random bits in 26 characters, sortable. */
  ulid: { id: Ulid; options: [] };
  /**
   * Nano ID: 21 URL-safe characters, 126 random bits, not sortable, reveals nothing. For another
   * length or alphabet, use `"randomId"`.
   */
  nanoId: { id: NanoId; options: [] };
  /** A random string id, 21 URL-safe characters by default. */
  randomId: { id: RandomId; options: [options?: IRandomIdOptions] };
  /** Milliseconds and a counter: sortable, readable, unique within one provider only. */
  timestampSequenceId: { id: TimestampSequenceId; options: [] };
}

/** The name of a kind of identifier. */
export type IdentifierKind = keyof IdentifierKinds;

/** The kinds that need a clock only. */
export type ClockedIdentifierKind = "timestampSequenceId";

/** The kinds that need randomness only. */
export type RandomizedIdentifierKind = "uuid4" | "nanoId" | "randomId";

/**
 * Generates identifiers of the kinds `TKind`: the narrow role code depends on, e.g.
 * `IIdentifierGenerator<"uuid7">`.
 */
export interface IIdentifierGenerator<TKind extends IdentifierKind = IdentifierKind> {
  /**
   * Type-only mark: never set at runtime. Keeps a provider of other kinds from passing for this
   * one, while a provider of more kinds still does.
   */
  readonly [offeredKinds]?: (kind: TKind) => void;
  /**
   * Generates an identifier of `kind`. From one provider, `"uuid7"`, `"ulid"` and
   * `"timestampSequenceId"` ids sort in creation order, even when the clock goes back.
   * @throws {TypeError} If this provider does not offer `kind`, or `options` is not an object.
   * @throws {RangeError} If an option is invalid, the clock returns no valid timestamp, a
   * declared sequence is exhausted, or a millisecond overflows with
   * `withMillisecondOverflow("throw")`.
   */
  readonly generate: <K extends TKind>(
    kind: K,
    ...options: IdentifierKinds[K]["options"]
  ) => IdentifierKinds[K]["id"];
}

/**
 * The clock identifiers read: milliseconds since the Unix epoch, as a whole number. A
 * `@solidora/time` provider's `clock` fits, so does `{ timestampNow: () => Date.now() }`.
 */
export interface ITimestampClock {
  /** Milliseconds since the Unix epoch. */
  timestampNow(): number;
}

/**
 * What `"uuid7"` and `"ulid"` do once one millisecond holds more ids than their random part can
 * count: `"advance"` moves to the next millisecond (RFC 9562 allows it), `"throw"` throws a
 * `RangeError`.
 */
export type MillisecondOverflowBehavior = "advance" | "throw";

/**
 * An identifier provider offering the kinds `TKind`: every role, today only
 * `IIdentifierGenerator`.
 */
export interface IIdentifierProvider<
  TKind extends IdentifierKind = IdentifierKind,
> extends IIdentifierGenerator<TKind> {}
