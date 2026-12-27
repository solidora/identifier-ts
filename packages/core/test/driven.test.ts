import { describe, expect, test } from "vite-plus/test";
import { createIdentifierProvider } from "../src/deterministic.ts";
import { bytesOf, countingSource, manualClock, replaying, ulidBits, uuidBits } from "./helpers.ts";

const MS = 1_734_815_980_000;

const driven = (draws: number[][], clock = manualClock(MS)) => {
  const source = replaying(...draws);
  const provider = createIdentifierProvider()
    .asDrivenBy((drive) => drive.withClock(clock).withRandomSource(source))
    .create();
  return { provider, source, clock };
};

describe("golden values", () => {
  test("uuid7 lays out milliseconds, version, 12 + 62 random bits and the variant", () => {
    const { provider } = driven([bytesOf(0xabcdef01, 0x12345678, 0x9abcdef0)]);
    // a = 0xabc (w0 >>> 20), b = 0x048d159e (w1 >>> 2), c = 0x9abcdef0
    expect(provider.generate("uuid7")).toBe("0193eb17-19e0-7abc-848d-159e9abcdef0");
  });

  test("uuid4 sets the version and variant bits of 4 words", () => {
    const { provider } = driven([bytesOf(0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff)]);
    expect(provider.generate("uuid4")).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    const zero = driven([bytesOf(0, 0, 0, 0)]).provider;
    expect(zero.generate("uuid4")).toBe("00000000-0000-4000-8000-000000000000");
  });

  test("ulid encodes milliseconds and 16 + 32 + 32 random bits in Crockford base32", () => {
    const { provider } = driven([bytesOf(0xabcdef01, 0x12345678, 0x9abcdef0)]);
    expect(provider.generate("ulid")).toBe("01JFNHE6F0NF6H4D2PF2DBSQQG");
    const expected = (BigInt(MS) << 80n) | (0xabcdn << 64n) | (0x12345678n << 32n) | 0x9abcdef0n;
    expect(ulidBits("01JFNHE6F0NF6H4D2PF2DBSQQG")).toBe(expected);
  });

  test("nanoId maps one byte per character, from the lowest byte of 6 words", () => {
    const bytes = [0, 25, 26, 51, 52, 61, 62, 63, 64, 127, 128, 255, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const { provider, source } = driven([[...bytes, 10, 11, 12]]);
    expect(provider.generate("nanoId")).toBe("AZaz09_-A-A-BCDEFGHIJ");
    expect(source.lengths).toEqual([24]);
  });

  test("randomId maps one word per character of a power-of-two alphabet", () => {
    const { provider } = driven([bytesOf(0, 1, 63, 64, 65)]);
    expect(provider.generate("randomId", { length: 5 })).toBe("AB-AB");
  });

  test("timestampSequenceId pads milliseconds and counter to 16 digits", () => {
    const clock = manualClock(MS);
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) => drive.withClock(clock))
      .create();
    expect(provider.generate("timestampSequenceId")).toBe("0001734815980000-0000000000000000");
    expect(provider.generate("timestampSequenceId")).toBe("0001734815980000-0000000000000001");
    clock.now = MS + 1;
    expect(provider.generate("timestampSequenceId")).toBe("0001734815980001-0000000000000000");
    clock.now = MS;
    expect(provider.generate("timestampSequenceId")).toBe("0001734815980001-0000000000000001");
  });
});

describe("words", () => {
  test("each id reads exactly its words in one call", () => {
    const source = countingSource();
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) => drive.withClock(manualClock()).withRandomSource(source))
      .create();
    provider.generate("uuid7");
    provider.generate("uuid4");
    provider.generate("ulid");
    provider.generate("nanoId");
    provider.generate("nanoId");
    provider.generate("randomId");
    provider.generate("randomId", { length: 3 });
    expect(source.lengths).toEqual([12, 16, 12, 24, 24, 84, 12]);
  });

  test("the same clock and bytes give the same ids", () => {
    const run = () => {
      const provider = createIdentifierProvider()
        .asDrivenBy((drive) => drive.withClock(manualClock()).withRandomSource(countingSource()))
        .create();
      return [provider.generate("uuid7"), provider.generate("ulid"), provider.generate("uuid4")];
    };
    expect(run()).toEqual(run());
  });

  test("a non-power-of-two alphabet draws a rejected word again, one word per call", () => {
    // 3 characters: words from 2^32 - (2^32 % 3) = 4294967295 on are drawn again.
    const { provider, source } = driven([bytesOf(0xffffffff, 4), bytesOf(0xffffffff), bytesOf(5)]);
    expect(provider.generate("randomId", { length: 2, alphabet: "xyz" })).toBe("zy");
    expect(source.lengths).toEqual([8, 4, 4]);
  });

  test("a source returning other bytes than asked for fails", () => {
    for (const wrong of [new Uint8Array(3), [1, 2, 3, 4], undefined]) {
      const provider = createIdentifierProvider()
        .asDrivenBy((drive) => drive.withRandomSource({ generateBytes: () => wrong as Uint8Array }))
        .create();
      expect(() => provider.generate("randomId", { length: 1 })).toThrow(
        new TypeError("The random source must return a Uint8Array of the 4 bytes asked for"),
      );
    }
  });
});

describe("ordering within one millisecond", () => {
  test("uuid7 grows by the third word + 1, carrying into b and a", () => {
    const { provider } = driven([
      bytesOf(0x00000000, 0xfffffffc, 0xffffffff),
      bytesOf(0, 0, 0),
      bytesOf(0, 0, 0xfffffffe),
    ]);
    const first = provider.generate("uuid7");
    const second = provider.generate("uuid7");
    const third = provider.generate("uuid7");
    expect(first).toBe("0193eb17-19e0-7000-bfff-ffffffffffff");
    // c + 1 overflows 32 bits: b (30 bits, all ones) carries into a.
    expect(second).toBe("0193eb17-19e0-7001-8000-000000000000");
    expect(third).toBe("0193eb17-19e0-7001-8000-0000ffffffff");
    expect([first, second, third].toSorted()).toEqual([first, second, third]);
  });

  test("ulid grows by the third word + 1, carrying into b and a", () => {
    const { provider } = driven([bytesOf(0x00000000, 0xffffffff, 0xffffffff), bytesOf(0, 0, 0)]);
    const first = provider.generate("ulid");
    const second = provider.generate("ulid");
    expect(ulidBits(second) - ulidBits(first)).toBe(1n);
    expect(ulidBits(second) & ((1n << 80n) - 1n)).toBe(1n << 64n);
  });

  test("a clock gone back keeps the last millisecond", () => {
    const clock = manualClock(MS);
    const { provider } = driven([bytesOf(0, 0, 0), bytesOf(0, 0, 0), bytesOf(0, 0, 0)], clock);
    const first = provider.generate("uuid7");
    clock.now = MS - 5;
    const second = provider.generate("uuid7");
    expect(uuidBits(second) - uuidBits(first)).toBe(1n);
    clock.now = MS + 1;
    expect(provider.generate("uuid7").startsWith("0193eb17-19e1-")).toBe(true);
  });

  const full = [bytesOf(0xffffffff, 0xffffffff, 0xffffffff), bytesOf(0, 0, 0)];

  test('"advance" moves an overflowing uuid7 or ulid to the next millisecond', () => {
    const v7 = driven(full.map((draw) => [...draw])).provider;
    expect(v7.generate("uuid7")).toBe("0193eb17-19e0-7fff-bfff-ffffffffffff");
    expect(v7.generate("uuid7")).toBe("0193eb17-19e1-7000-8000-000000000000");
    const ulid = driven(full.map((draw) => [...draw])).provider;
    const first = ulid.generate("ulid");
    expect(ulidBits(ulid.generate("ulid")) >> 80n).toBe(BigInt(MS + 1));
    expect(ulidBits(first) >> 80n).toBe(BigInt(MS));
  });

  test('"throw" throws on overflow and keeps the last state', () => {
    const source = replaying(...full, bytesOf(0, 0, 0));
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) =>
        drive.withClock(manualClock(MS)).withMillisecondOverflow("throw").withRandomSource(source),
      )
      .create();
    provider.generate("uuid7");
    const error = new RangeError(
      `Millisecond ${MS} holds no more "uuid7" ids; withMillisecondOverflow("advance") moves to the next millisecond`,
    );
    expect(() => provider.generate("uuid7")).toThrow(error);
    expect(() => provider.generate("uuid7")).toThrow(error);
  });

  test("the last millisecond a uuid7 holds cannot advance", () => {
    const { provider } = driven(full, manualClock(2 ** 48 - 1));
    provider.generate("uuid7");
    expect(() => provider.generate("uuid7")).toThrow(
      new RangeError(
        `Millisecond ${2 ** 48 - 1} holds no more "uuid7" ids, and it is the last one a "uuid7" can hold`,
      ),
    );
  });
});

describe("clock values", () => {
  test.each([-1, 1.5, Number.NaN, 2 ** 48])("%s is refused by uuid7", (now) => {
    const { provider } = driven([], manualClock(now));
    expect(() => provider.generate("uuid7")).toThrow(
      new RangeError(
        `The clock returned ${now}; a "uuid7" needs a whole number of milliseconds from 0 to ${2 ** 48 - 1}`,
      ),
    );
  });

  test("timestampSequenceId takes any safe integer of at least 0", () => {
    const clock = manualClock(Number.MAX_SAFE_INTEGER);
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) => drive.withClock(clock))
      .create();
    expect(provider.generate("timestampSequenceId")).toBe("9007199254740991-0000000000000000");
    clock.now = -1;
    expect(() => provider.generate("timestampSequenceId")).toThrow(RangeError);
  });
});

describe("kinds follow the sources", () => {
  test("a clock alone offers timestampSequenceId only", () => {
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) => drive.withClock(manualClock()))
      .create();
    expect(() => (provider.generate as (kind: string) => string)("uuid4")).toThrow(
      new TypeError('This provider offers "timestampSequenceId", not "uuid4"'),
    );
  });

  test("a random source alone offers uuid4, nanoId and randomId", () => {
    const provider = createIdentifierProvider()
      .asDrivenBy((drive) => drive.withRandomSource(countingSource()))
      .create();
    expect(provider.generate("uuid4")).toMatch(/^[0-9a-f-]{36}$/);
    expect(() => (provider.generate as (kind: string) => string)("uuid7")).toThrow(
      new TypeError('This provider offers "uuid4", "nanoId" and "randomId", not "uuid7"'),
    );
  });
});

describe("builder errors", () => {
  const call = (drive: unknown) => () =>
    createIdentifierProvider().asDrivenBy(
      drive as Parameters<ReturnType<typeof createIdentifierProvider>["asDrivenBy"]>[0],
    );

  test("a missing function", () => {
    expect(call(undefined)).toThrow(
      new TypeError(
        "asDrivenBy() takes a function, e.g. (drive) => drive.withClock(clock).withRandomSource(bytes)",
      ),
    );
  });

  test("a function returning something else", () => {
    expect(call(() => ({}))).toThrow(
      new TypeError(
        "asDrivenBy() needs its function to return what it was given, e.g. (drive) => drive.withClock(clock).withRandomSource(bytes)",
      ),
    );
  });

  test("no source", () => {
    expect(call((drive: unknown) => drive)).toThrow(
      new TypeError(
        "asDrivenBy() needs a clock, a random source or both, e.g. (drive) => drive.withClock(clock).withRandomSource(bytes)",
      ),
    );
  });

  test("an overflow behavior without a clock", () => {
    expect(
      call(
        (drive: {
          withRandomSource(s: unknown): { withMillisecondOverflow(b: string): unknown };
        }) => drive.withRandomSource(countingSource()).withMillisecondOverflow("throw"),
      ),
    ).toThrow(
      new TypeError(
        'asDrivenBy(): withMillisecondOverflow() applies to "uuid7" and "ulid", which need withClock() too',
      ),
    );
  });

  test("invalid inputs", () => {
    expect(call((drive: { withClock(c: unknown): unknown }) => drive.withClock({}))).toThrow(
      new TypeError(
        "withClock() takes a clock: an object with timestampNow(), e.g. a @solidora/time provider's clock",
      ),
    );
    expect(
      call((drive: { withRandomSource(s: unknown): unknown }) => drive.withRandomSource(null)),
    ).toThrow(
      new TypeError(
        "withRandomSource() takes a byte source: an object with generateBytes({ length })",
      ),
    );
    expect(
      call((drive: { withClock(c: unknown): { withMillisecondOverflow(b: unknown): unknown } }) =>
        drive.withClock(manualClock()).withMillisecondOverflow("wrap"),
      ),
    ).toThrow(new TypeError('withMillisecondOverflow() takes "advance" or "throw", not "wrap"'));
  });
});

test("options changed once drive returned don't change the builder", () => {
  let late = (): void => {};
  const builder = createIdentifierProvider().asDrivenBy((drive) => {
    const options = drive.withClock(manualClock(MS)).withRandomSource(replaying(bytesOf(0, 0, 0)));
    late = () => {
      options
        .withClock(manualClock(0))
        .withRandomSource(replaying(bytesOf(0xffffffff, 0xffffffff, 0xffffffff)));
    };
    return options;
  });
  late();
  expect(builder.create().generate("uuid7")).toBe("0193eb17-19e0-7000-8000-000000000000");
});
