// Native mode, for production: secure randomness and the real clock. The ids change on every run.
import { createIdentifierProvider } from "@solidora/identifier";
import { createTimeProvider } from "@solidora/time";
import { adapter } from "@solidora/time-adapter-native";
import { createOrder } from "./order.ts";

const time = createTimeProvider(adapter).asNative().create();
const identifiers = createIdentifierProvider()
  .asNative((native) => native.withClock(time.clock))
  .create();

console.log("order              ", createOrder(identifiers, "book"));
console.log("uuid7              ", identifiers.generate("uuid7"));
console.log("uuid4              ", identifiers.generate("uuid4"));
console.log("ulid               ", identifiers.generate("ulid"));
console.log("nanoId             ", identifiers.generate("nanoId"));
console.log("randomId           ", identifiers.generate("randomId"));
console.log(
  "randomId (6 digits)",
  identifiers.generate("randomId", { length: 6, alphabet: "0123456789" }),
);
console.log("timestampSequenceId", identifiers.generate("timestampSequenceId"));
