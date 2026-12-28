// The native provider, from the package's main entry.
import { createIdentifierProvider } from "@solidora/identifier";
import { ULID, UUID4, UUID7, check, checkThrows, scenario } from "./scenario.ts";

const provider = createIdentifierProvider()
  .asNative((native) => native.withClock({ timestampNow: () => Date.now() }))
  .create();

export const done: Promise<void> = scenario({
  "uuid7 ids are valid and sorted": () => {
    const ids = Array.from({ length: 1000 }, () => provider.generate("uuid7"));
    check(
      ids.every((id) => UUID7.test(id)),
      "uuid7 format",
    );
    check(ids.join() === ids.toSorted().join(), "uuid7 order");
    check(new Set(ids).size === ids.length, "uuid7 unique");
  },
  "uuid4, ulid, nanoId, randomId and timestampSequenceId ids are valid": () => {
    check(UUID4.test(provider.generate("uuid4")), "uuid4 format");
    check(ULID.test(provider.generate("ulid")), "ulid format");
    check(/^[\w-]{21}$/.test(provider.generate("nanoId")), "nanoId format");
    check(/^[\w-]{21}$/.test(provider.generate("randomId")), "randomId format");
    check(/^\d{16}-\d{16}$/.test(provider.generate("timestampSequenceId")), "sequence format");
  },
  "without a clock only random kinds are offered": () => {
    const random = createIdentifierProvider().asNative().create();
    check(UUID4.test(random.generate("uuid4")), "uuid4 format");
    checkThrows(
      () => (random.generate as (kind: string) => string)("uuid7"),
      TypeError,
      "uuid7 without a clock",
    );
  },
});
