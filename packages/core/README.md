# @solidora/identifier

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz_small.svg)](https://stackblitz.com/github/solidora/identifier-ts/tree/main/playground)
[![npm](https://img.shields.io/npm/v/@solidora%2Fidentifier.svg?cacheSeconds=43200)](https://npmx.dev/package/@solidora/identifier)
[![jsr](https://img.shields.io/jsr/v/@solidora/identifier?cacheSeconds=43200)](https://jsr.io/@solidora/identifier)
[![license](https://img.shields.io/npm/l/@solidora/identifier?cacheSeconds=43200)](https://github.com/solidora/identifier-ts/blob/main/LICENSE)

<p align="center">
  <a href="https://solidora.github.io"><img alt="Solidora" src="https://solidora.github.io/solidora-mark.svg" height="128"></a>
</p>

`@solidora/identifier` makes identifiers an injectable dependency. Code that needs an id receives a provider instead of calling `crypto.randomUUID()` directly. Secure randomness and your clock in production. Deterministic in tests: declared ids, or ids driven by a clock and bytes you control.

ESM and CommonJS, tree-shakable, for Node, browsers, Deno, Bun and Workers.

**`@solidora/identifier` is still in a PRE-MAJOR version and subject to BREAKING CHANGES; use it with caution!**

## Install

```bash
npm install @solidora/identifier
```

```bash
deno add jsr:@solidora/identifier
```

## Quick start

```ts
import { createIdentifierProvider, type IIdentifierGenerator } from "@solidora/identifier";
import { createTimeProvider } from "@solidora/time";
import { adapter } from "@solidora/time-adapter-native";

function createOrder(identifiers: IIdentifierGenerator<"uuid7">, item: string) {
  return { id: identifiers.generate("uuid7"), item };
}

const time = createTimeProvider(adapter).asNative().create();
const identifiers = createIdentifierProvider()
  .asNative((native) => native.withClock(time.clock))
  .create();
createOrder(identifiers, "book");
```

The clock is any `{ timestampNow(): number }`: a [`@solidora/time`](https://npmx.dev/package/@solidora/time) provider's `clock`, as here, or `{ timestampNow: () => Date.now() }`.

In tests, declare the ids:

```ts
import { createIdentifierProvider } from "@solidora/identifier/deterministic";

const identifiers = createIdentifierProvider()
  .asArranged((arrange) => arrange.withFixed("uuid7", "0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80"))
  .create();
expect(createOrder(identifiers, "book").id).toBe("0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80");
```

## Kinds

One method generates every kind: `generate(kind, ...options)`. Code that needs one kind asks for the narrow role, e.g. `IIdentifierGenerator<"uuid7">`; `IIdentifierProvider` is the whole provider, today the same as the generator.

| Kind                    | Example                                | Sortable | Needs          |
| ----------------------- | -------------------------------------- | -------- | -------------- |
| `"uuid7"`               | `0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80` | yes      | clock + random |
| `"uuid4"`               | `6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f` | no       | random         |
| `"ulid"`                | `01HZX3Q8K4M2N7P9R5T6V8W0YZ`           | yes      | clock + random |
| `"nanoId"`              | `V1StGXR8_Z5jdHi6B-myT`                | no       | random         |
| `"randomId"`            | `k3v9x0q7`                             | no       | random         |
| `"timestampSequenceId"` | `0001734815980000-0000000000000000`    | yes      | clock          |

- `"uuid7"` and `"uuid4"` follow RFC 9562, lowercase. A `"uuid7"` reveals its creation time to the millisecond: prefer `"uuid4"` for ids shown publicly.
- `"ulid"` is 48-bit milliseconds and 80 random bits in 26 Crockford base32 characters.
- `"nanoId"` is a [Nano ID](https://github.com/ai/nanoid): always 21 characters from the 64 URL-safe `A-Za-z0-9_-`, 126 random bits. For another length or alphabet, use `"randomId"`.
- `"randomId"` takes `{ length, alphabet }`: 21 characters from the 64 URL-safe `A-Za-z0-9_-` by default, each character equally likely.
- `"timestampSequenceId"` is milliseconds and a counter within that millisecond, both zero-padded to 16 digits so string order is creation order. It is unique within one provider only.

Ids are branded strings (`Uuid`, `Ulid`, `NanoId`, `RandomId`, `TimestampSequenceId`): they work anywhere a string does, and the compiler keeps a `Ulid` out of a `Uuid` slot.

The kinds a provider offers follow the sources its builder got. Asking for another kind is a compile error, and a `TypeError` at runtime.

| Sources        | Kinds                               |
| -------------- | ----------------------------------- |
| clock only     | `"timestampSequenceId"`             |
| random only    | `"uuid4"`, `"nanoId"`, `"randomId"` |
| clock + random | every kind                          |

## Ordering

From one provider, `"uuid7"`, `"ulid"` and `"timestampSequenceId"` ids always sort in creation order, even when the clock goes back: the last millisecond is kept. Within one millisecond, the random part of a `"uuid7"` or `"ulid"` grows by a random step, so ids stay sorted and hard to guess; about 2^42 `"uuid7"` or 2^48 `"ulid"` ids fit in one millisecond on average. Past that, `withMillisecondOverflow("advance")` (the default) moves to the next millisecond, as RFC 9562 allows, and `withMillisecondOverflow("throw")` throws a `RangeError`.

## Native provider

`createIdentifierProvider().asNative()` draws every random bit from `crypto.getRandomValues`, through `@solidora/random`'s `cryptoRandomSource`, as RFC 9562 asks: there is no way to give it weaker randomness. The clock is yours to inject: any `{ timestampNow(): number }`, such as a `@solidora/time` provider's `clock`.

```ts
createIdentifierProvider().asNative().create(); // "uuid4", "nanoId" and "randomId"

createIdentifierProvider()
  .asNative((native) => native.withClock(clock).withMillisecondOverflow("throw"))
  .create(); // every kind
```

## Deterministic providers

`@solidora/identifier/deterministic` offers two modes.

### Arranged

`asArranged((arrange) => …)` returns the ids you declare, per kind, taken as is with no format check, so a test can use any string. Only the declared kinds are offered.

```ts
createIdentifierProvider()
  .asArranged((arrange) =>
    arrange
      .withSequence("uuid7", [first, second], { whenExhausted: "cycle" }) // first, second, first, …
      .withFixed("ulid", "01HZX3Q8K4M2N7P9R5T6V8W0YZ"),
  )
  .create(); // IIdentifierProvider<"uuid7" | "ulid">
```

A sequence returns each id once, in order. Its `whenExhausted` option says what happens next: `"throw"` a `RangeError` (the default), `"cycle"` back to the first id, or `"repeatLast"` id forever. `withFixed` is a one-id sequence that repeats.

### Driven

`asDrivenBy((drive) => drive.withClock(clock).withRandomSource(bytes))` runs the native algorithms on a clock and a byte source you control, so the same inputs give the same ids on every run. `bytes` is any `{ generateBytes({ length }) }`, the same type random's and cryptography's `drive.withSource()` take. Each id reads its 32-bit words (little-endian) in one call: 4 for `"uuid4"`, 3 for `"uuid7"` and `"ulid"`, 6 for `"nanoId"`, one per character for `"randomId"` (a few more for an alphabet whose size is not a power of two).

With a `@solidora/time` manual clock, a test moves time itself:

```ts
import { createIdentifierProvider } from "@solidora/identifier/deterministic";
import { createTimeProvider } from "@solidora/time/deterministic";
import { adapter } from "@solidora/time-adapter-native";

using time = createTimeProvider(adapter)
  .asManual((manual) => manual.withInitialTime("2026-01-01T00:00Z"))
  .create();
const identifiers = createIdentifierProvider()
  .asDrivenBy((drive) => drive.withClock(time.clock))
  .create();

identifiers.generate("timestampSequenceId"); // "0001767225600000-0000000000000000"
identifiers.generate("timestampSequenceId"); // "0001767225600000-0000000000000001"
time.clock.moveBy({ seconds: 1 });
identifiers.generate("timestampSequenceId"); // "0001767225601000-0000000000000000"
```

Ids are only as unguessable as the byte source: never use a deterministic provider in production.

## Errors

- `TypeError`: a wrong argument, a kind the provider doesn't offer, or a byte source returning other bytes than asked for.
- `RangeError`: an invalid `randomId` option, a clock returning no valid timestamp, a used-up sequence (with `whenExhausted: "throw"`), or a millisecond overflow with `withMillisecondOverflow("throw")`.

## Compatibility

[See compatibility](https://solidora.github.io/typescript/#compatibility)

## License

[MIT](https://github.com/solidora/identifier-ts/blob/main/LICENSE)
