import { expectTypeOf, test } from "vite-plus/test";
import {
  createIdentifierProvider as createNative,
  type IdentifierKind,
  type IIdentifierGenerator,
  type IIdentifierProvider,
  type NanoId,
  type RandomId,
  type TimestampSequenceId,
  type Ulid,
  type Uuid,
} from "../src/index.ts";
import { createIdentifierProvider } from "../src/deterministic.ts";
import { countingSource, manualClock } from "./helpers.ts";

// These tests run in the type checker (`vp check`): each @ts-expect-error must stay an error.
// The calls that must not compile sit in functions never called, so they never run.

const clock = manualClock();
const bytes = countingSource();

test("native shapes follow the clock", () => {
  const random = createNative().asNative().create();
  expectTypeOf(random).toEqualTypeOf<IIdentifierProvider<"uuid4" | "nanoId" | "randomId">>();
  expectTypeOf(random.generate("uuid4")).toEqualTypeOf<Uuid>();
  expectTypeOf(random.generate("nanoId")).toEqualTypeOf<NanoId>();
  expectTypeOf(random.generate("randomId", { length: 12 })).toEqualTypeOf<RandomId>();

  const all = createNative()
    .asNative((native) => native.withClock(clock).withMillisecondOverflow("throw"))
    .create();
  expectTypeOf(all).toEqualTypeOf<IIdentifierProvider<IdentifierKind>>();
  expectTypeOf(all.generate("ulid")).toEqualTypeOf<Ulid>();
  expectTypeOf(all.generate("timestampSequenceId")).toEqualTypeOf<TimestampSequenceId>();

  expectTypeOf(() => {
    // @ts-expect-error no clock, no uuid7
    random.generate("uuid7");
    // @ts-expect-error uuid7 takes no options
    all.generate("uuid7", {});
    // @ts-expect-error not a kind
    all.generate("uuid1");
    // @ts-expect-error the overflow behavior needs a clock first
    createNative().asNative((native) => native.withMillisecondOverflow("throw"));
  }).toBeFunction();
});

test("driven shapes follow the sources", () => {
  const clocked = createIdentifierProvider()
    .asDrivenBy((drive) => drive.withClock(clock))
    .create();
  expectTypeOf(clocked).toEqualTypeOf<IIdentifierProvider<"timestampSequenceId">>();
  const randomized = createIdentifierProvider()
    .asDrivenBy((drive) => drive.withRandomSource(bytes))
    .create();
  expectTypeOf(randomized).toEqualTypeOf<IIdentifierProvider<"uuid4" | "nanoId" | "randomId">>();
  const both = createIdentifierProvider()
    .asDrivenBy((drive) =>
      drive.withRandomSource(bytes).withClock(clock).withMillisecondOverflow("advance"),
    )
    .create();
  expectTypeOf(both).toEqualTypeOf<IIdentifierProvider<IdentifierKind>>();

  expectTypeOf(() => {
    // @ts-expect-error no source
    createIdentifierProvider().asDrivenBy((drive) => drive);
    createIdentifierProvider().asDrivenBy((drive) =>
      // @ts-expect-error the overflow behavior needs a clock first
      drive.withRandomSource(bytes).withMillisecondOverflow("throw"),
    );
  }).toBeFunction();
});

test("arranged shapes follow the declarations", () => {
  const arranged = createIdentifierProvider()
    .asArranged((arrange) => arrange.withFixed("ulid", "x").withSequence("uuid7", ["y"]))
    .create();
  expectTypeOf(arranged).toEqualTypeOf<IIdentifierProvider<"ulid" | "uuid7">>();

  expectTypeOf(() => {
    // @ts-expect-error not declared
    arranged.generate("uuid4");
    const nothing = createIdentifierProvider().asArranged((arrange) => arrange);
    // @ts-expect-error nothing declared
    nothing.create();
    // @ts-expect-error not a kind
    createIdentifierProvider().asArranged((arrange) => arrange.withFixed("uuid1", "x"));
  }).toBeFunction();
});

test("a provider of more kinds fits a narrower need, not the other way round", () => {
  const all = createNative()
    .asNative((native) => native.withClock(clock))
    .create();
  const narrow: IIdentifierGenerator<"uuid7"> = all;
  expectTypeOf(narrow.generate("uuid7")).toEqualTypeOf<Uuid>();
  const random = createNative().asNative().create();
  expectTypeOf(random).not.toMatchTypeOf<IIdentifierGenerator<"uuid7">>();
  expectTypeOf(random).not.toMatchTypeOf<IIdentifierProvider<"uuid7">>();
  expectTypeOf(all).toMatchTypeOf<IIdentifierProvider<"uuid4" | "nanoId" | "randomId">>();
});

test("ids are branded strings", () => {
  expectTypeOf<Uuid>().toMatchTypeOf<string>();
  expectTypeOf<string>().not.toMatchTypeOf<Uuid>();
  expectTypeOf<Ulid>().not.toMatchTypeOf<Uuid>();
  expectTypeOf<RandomId>().not.toMatchTypeOf<NanoId>();
  expectTypeOf<RandomId>().not.toMatchTypeOf<TimestampSequenceId>();
});
