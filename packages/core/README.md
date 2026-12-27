# @solidora/identifier

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz_small.svg)](https://stackblitz.com/github/solidora/identifier-ts/tree/main/playground)
[![npm](https://img.shields.io/npm/v/@solidora%2Fidentifier.svg?cacheSeconds=43200)](https://npmx.dev/package/@solidora/identifier)
[![jsr](https://img.shields.io/jsr/v/@solidora/identifier?cacheSeconds=43200)](https://jsr.io/@solidora/identifier)
[![license](https://img.shields.io/npm/l/@solidora/identifier?cacheSeconds=43200)](https://github.com/solidora/identifier-ts/blob/main/LICENSE)

<p align="center">
  <a href="https://solidora.github.io"><img alt="Solidora" src="https://solidora.github.io/solidora-mark.svg" height="128"></a>
</p>

## Solid identifiers. Own identity. Better tests.

`@solidora/identifier` is a plain and DI-friendly object that replaces direct calls to `crypto.randomUUID()` or to an id library: generate UUIDs, ULIDs, Nano IDs and more.

Secure randomness and your clock in production, fully deterministic in tests.  
ESM and CommonJS, for Node, browsers, Deno, Bun and Workers.

**`@solidora/identifier` is still in a PRE-MAJOR version and subject to BREAKING CHANGES!**

## Philosophy

`@solidora/identifier` makes identifiers an explicit, injectable dependency: a single object that generates every kind of id, swappable per call site.

Ids are scoped per call site and never leak into unrelated code, making tests deterministic by design. In a test, an id is the one your test declared, and only for the code that received the provider. No global patch, no restore or cleanup step.

Your code says what it needs (a `"uuid7"`) instead of how to compute it, and a test compares the whole result instead of ignoring its id.

## Features

- **Several modes**: native, arranged (ids you declare), and driven by a clock and bytes - same API for production and tests.
- **Six kinds of ids**: `"uuid7"`, `"uuid4"`, `"ulid"`, `"nanoId"`, `"randomId"` and `"timestampSequenceId"`.
- **Always sorted**: the kinds based on time sort in creation order within a provider, even when the clock goes back.
- **Secure by design**: native ids draw every random bit from `crypto.getRandomValues()`, with no weaker option.
- **Your clock**: use a [`@solidora/time`](https://npmx.dev/package/@solidora/time) one, or any `{ timestampNow(): number }`.
- **Your randomness**: in tests, drive the ids with the bytes of any `{ generateBytes({ length }): Uint8Array }`.
- **Typed ids**: the compiler keeps each id type in its own slot, and all work anywhere a string does.
- **Narrow interfaces**: code can ask for only what it uses, such as `IIdentifierGenerator<"uuid7">`.
- **Tree-shakable**: no deterministic identifier providers bundled when not imported.

## Install

```bash
npm install @solidora/identifier
```

```bash
deno add jsr:@solidora/identifier
```

## Usage

```typescript
// PROD: import the default production identifier provider
import { createIdentifierProvider, type IIdentifierGenerator } from "@solidora/identifier";

class OrderService {
  constructor(private readonly identifiers: IIdentifierGenerator<"uuid7">) {}

  createOrder(item: string) {
    return { id: this.identifiers.generate("uuid7"), item };
  }
}

// create a production identifier provider
const identifiers = createIdentifierProvider()
  .asNative((native) => native.withClock({ timestampNow: () => Date.now() }))
  .create();
new OrderService(identifiers).createOrder("book");
```

```typescript
// TEST: import the deterministic identifier provider
import { createIdentifierProvider } from "@solidora/identifier/deterministic";

it("gives the order an id", () => {
  const id = "0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80";
  // create a deterministic identifier provider
  const identifiers = createIdentifierProvider()
    .asArranged((arrange) => arrange.withFixed("uuid7", id))
    .create();

  expect(new OrderService(identifiers).createOrder("book")).toEqual({ id, item: "book" });
});
```

Similar idea with time involved: driven by a manual clock of [`@solidora/time`](https://npmx.dev/package/@solidora/time), ids follow the time that the test sets.

```typescript
// TEST: the test moves the clock, and the ids follow
import { createIdentifierProvider } from "@solidora/identifier/deterministic";
import { createTimeProvider } from "@solidora/time/deterministic";
import { adapter } from "@solidora/time-adapter-native";

it("generates ids in creation order", () => {
  using time = createTimeProvider(adapter)
    .asManual((manual) => manual.withInitialTime("2026-01-01T00:00Z"))
    .create();
  const identifiers = createIdentifierProvider()
    .asDrivenBy((drive) => drive.withClock(time.clock))
    .create();

  expect(identifiers.generate("timestampSequenceId")).toBe("0001767225600000-0000000000000000");
  expect(identifiers.generate("timestampSequenceId")).toBe("0001767225600000-0000000000000001");
  time.clock.moveBy({ seconds: 1 });
  expect(identifiers.generate("timestampSequenceId")).toBe("0001767225601000-0000000000000000");
});
```

## Identifier modes

| Mode                     | Behavior                                          | Typical use                            | Note                                            |
| ------------------------ | ------------------------------------------------- | -------------------------------------- | ----------------------------------------------- |
| Native                   | `crypto.getRandomValues()` and the clock you give | Production                             | Kinds based on time need a clock                |
| Arranged, fixed          | Always the id you declared                        | Tests of a single id                   | Any string is accepted                          |
| Arranged, sequence       | Returns the ids you declared, in order            | Tests of several ids                   | Throws once every id was returned               |
| Driven by a clock, bytes | Runs the native algorithms on what you give       | Tests over many ids, or as time passes | As guessable as the bytes: never for production |

```typescript
// from "@solidora/identifier"
createIdentifierProvider().asNative().create(); // "uuid4", "nanoId" and "randomId"
createIdentifierProvider()
  .asNative((native) => native.withClock(clock))
  .create(); // every kind

// from "@solidora/identifier/deterministic"
createIdentifierProvider()
  .asArranged((arrange) => arrange.withFixed("ulid", "01HZX3Q8K4M2N7P9R5T6V8W0YZ"))
  .create();
createIdentifierProvider()
  .asArranged((arrange) =>
    arrange.withSequence("uuid7", [first, second], { whenExhausted: "cycle" }),
  )
  .create();
createIdentifierProvider()
  .asDrivenBy((drive) => drive.withClock(clock).withRandomSource(bytes))
  .create();
```

`whenExhausted` says what a sequence does once every id was returned: `"throw"` (the default) throws a `RangeError`, `"cycle"` starts over from the first id, `"repeatLast"` keeps returning the last one.

A provider offers only the kinds it can generate: asking for another one doesn't compile.

## Baseline API

Every identifier provider has one method, `generate`, which takes the kind of id:

```typescript
identifiers.generate("uuid7");
identifiers.generate("randomId", { length: 8, alphabet: "0123456789abcdef" });
```

| Kind                    | Example                                | Sortable | Needs          |
| ----------------------- | -------------------------------------- | -------- | -------------- |
| `"uuid7"`               | `0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80` | yes      | clock + random |
| `"uuid4"`               | `6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f` | no       | random         |
| `"ulid"`                | `01HZX3Q8K4M2N7P9R5T6V8W0YZ`           | yes      | clock + random |
| `"nanoId"`              | `V1StGXR8_Z5jdHi6B-myT`                | no       | random         |
| `"randomId"`            | `k3v9x0q7`                             | no       | random         |
| `"timestampSequenceId"` | `0001734815980000-0000000000000000`    | yes      | clock          |

A `"uuid7"` or a `"ulid"` reveals when it was created: prefer `"uuid4"` for ids shown publicly.

A `"timestampSequenceId"` is unique within one provider only.

## Errors

- `TypeError`: a wrong argument, or a kind the provider doesn't offer.
- `RangeError`: a wrong `"randomId"` option, a clock that returns no valid timestamp, or a used-up sequence.

## Learn more

- [Guide](https://solidora.github.io/typescript/identifier/) - Read the guide
- [API](https://solidora.github.io/typescript/identifier/api/) - Browse the library API
- [CONTRIBUTING.md](https://github.com/solidora/.github/blob/main/CONTRIBUTING.md) - reporting bugs/features, workflow, releases (shared by every solidora repository).
- [DEVELOPMENT.md](https://github.com/solidora/identifier-ts/blob/main/DEVELOPMENT.md) - development setup and commands for this repository.
- [CHANGELOG.md](https://github.com/solidora/identifier-ts/blob/main/packages/core/CHANGELOG.md) - changes log.

## Compatibility

[See compatibility](https://solidora.github.io/typescript/#compatibility)

## License

[MIT](https://github.com/solidora/identifier-ts/blob/main/LICENSE)
