// Deterministic modes, for tests: the ids are the same on every run.
import { createIdentifierProvider } from "@solidora/identifier/deterministic";
import { createTimeProvider } from "@solidora/time/deterministic";
import { adapter } from "@solidora/time-adapter-native";
import { createOrder } from "./order.ts";

// Arranged: you declare the ids. createOrder takes a generator of every kind, so each kind is declared.
const arranged = createIdentifierProvider()
  .asArranged((arrange) =>
    arrange
      .withSequence("uuid7", ["first-order", "second-order"], { whenExhausted: "cycle" })
      .withFixed("uuid4", "my-uuid4")
      .withFixed("ulid", "my-ulid")
      .withFixed("nanoId", "my-nano-id")
      .withFixed("randomId", "my-random-id")
      .withFixed("timestampSequenceId", "my-timestamp-sequence-id"),
  )
  .create();

console.log("arranged", createOrder(arranged, "book"));
console.log("arranged", createOrder(arranged, "pen"));
console.log("arranged", createOrder(arranged, "lamp"));

// Driven: the native algorithms, on a clock and bytes you control.
const time = createTimeProvider(adapter)
  .asManual((manual) => manual.withInitialTime("2026-01-01T00:00Z"))
  .create();
const driven = createIdentifierProvider()
  .asDrivenBy((drive) =>
    drive
      .withClock(time.clock)
      .withRandomSource({ generateBytes: ({ length }) => new Uint8Array(length).fill(42) }),
  )
  .create();

console.log("driven  ", createOrder(driven, "book"));
time.clock.moveBy({ seconds: 1 });
console.log("driven  ", createOrder(driven, "pen"));
console.log("driven  ", driven.generate("ulid"));
