// The deterministic providers, from the package's deterministic entry.
import { createIdentifierProvider } from "@solidora/identifier/deterministic";
import { check, checkThrows, scenario } from "./scenario.ts";

/** Little-endian bytes of 0xabcdef01, 0x12345678, 0x9abcdef0: the unit tests' golden words. */
const words = [0x01, 0xef, 0xcd, 0xab, 0x78, 0x56, 0x34, 0x12, 0xf0, 0xde, 0xbc, 0x9a];
const driven = () =>
  createIdentifierProvider()
    .asDrivenBy((drive) =>
      drive
        .withClock({ timestampNow: () => 1_734_815_980_000 })
        .withRandomSource({ generateBytes: () => Uint8Array.from(words) }),
    )
    .create();

export const done: Promise<void> = scenario({
  "driven ids match the golden values": () => {
    const uuid7 = driven().generate("uuid7");
    check(uuid7 === "0193eb17-19e0-7abc-848d-159e9abcdef0", `uuid7: got ${uuid7}`);
    const ulid = driven().generate("ulid");
    check(ulid === "01JFNHE6F0NF6H4D2PF2DBSQQG", `ulid: got ${ulid}`);
  },
  "arranged ids come back as declared": () => {
    const provider = createIdentifierProvider()
      .asArranged((arrange) => arrange.withSequence("uuid4", ["a", "b"]).withFixed("ulid", "c"))
      .create();
    check(provider.generate("uuid4") === "a" && provider.generate("uuid4") === "b", "sequence");
    check(provider.generate("ulid") === "c", "fixed");
    checkThrows(() => provider.generate("uuid4"), RangeError, "exhausted sequence");
  },
});
