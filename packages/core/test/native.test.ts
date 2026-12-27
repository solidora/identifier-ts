import { describe, expect, test, vi } from "vite-plus/test";
import { createIdentifierProvider } from "../src/index.ts";
import { manualClock, ulidBits, uuidBits } from "./helpers.ts";

const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

describe("without a clock", () => {
  const provider = createIdentifierProvider().asNative().create();

  test("uuid4 ids are valid and unique", () => {
    const ids = Array.from({ length: 2000 }, () => provider.generate("uuid4"));
    for (const id of ids) expect(id).toMatch(UUID4);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("nanoId ids are 21 URL-safe characters, all different across batches", () => {
    const ids = Array.from({ length: 2000 }, () => provider.generate("nanoId"));
    for (const id of ids) expect(id).toMatch(/^[\w-]{21}$/);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(ids.join("")).size).toBe(64);
  });

  test("randomId ids default to 21 URL-safe characters", () => {
    const ids = Array.from({ length: 2000 }, () => provider.generate("randomId"));
    for (const id of ids) expect(id).toMatch(/^[\w-]{21}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("randomId takes a length and an alphabet, emoji included", () => {
    expect(provider.generate("randomId", { length: 64, alphabet: "01" })).toMatch(/^[01]{64}$/);
    const emoji = provider.generate("randomId", { length: 5, alphabet: "🍎🍐🍊" });
    expect(Array.from(emoji)).toHaveLength(5);
    for (const fruit of emoji) expect("🍎🍐🍊").toContain(fruit);
    // Back to the default alphabet after a custom one, and a longer buffer after a shorter one.
    expect(provider.generate("randomId", { length: 300 })).toMatch(/^[\w-]{300}$/);
    expect(provider.generate("randomId", { alphabet: "ab" })).toMatch(/^[ab]{21}$/);
  });

  test("every character of the alphabet comes out", () => {
    // The same alphabet twice in a row is parsed once.
    provider.generate("randomId", { alphabet: "abcdefg" });
    const seen = new Set(provider.generate("randomId", { length: 2000, alphabet: "abcdefg" }));
    expect(seen.size).toBe(7);
  });

  test("asNative() with a function setting no clock is the same", () => {
    const same = createIdentifierProvider()
      .asNative((native) => native)
      .create();
    expect(same.generate("uuid4")).toMatch(UUID4);
    expect(() => (same.generate as (kind: string) => string)("uuid7")).toThrow(
      new TypeError('This provider offers "uuid4", "nanoId" and "randomId", not "uuid7"'),
    );
  });
});

describe("with a clock", () => {
  test("uuid7 and ulid ids are valid, unique and sorted within one millisecond", () => {
    const clock = manualClock();
    const provider = createIdentifierProvider()
      .asNative((native) => native.withClock(clock))
      .create();
    for (const [kind, format, bits] of [
      ["uuid7", UUID7, uuidBits],
      ["ulid", ULID, ulidBits],
    ] as const) {
      const ids = Array.from({ length: 2000 }, () => provider.generate(kind));
      for (const id of ids) expect(id).toMatch(format);
      expect(ids.toSorted()).toEqual(ids);
      expect(new Set(ids.map(bits)).size).toBe(ids.length);
    }
    expect(provider.generate("timestampSequenceId")).toBe("0001734815980000-0000000000000000");
  });

  test("a Date.now clock gives the current time", () => {
    const provider = createIdentifierProvider()
      .asNative((native) =>
        native.withClock({ timestampNow: () => Date.now() }).withMillisecondOverflow("throw"),
      )
      .create();
    const before = Date.now();
    const ms = Number(uuidBits(provider.generate("uuid7")) >> 80n);
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(Date.now());
  });

  test("each provider keeps its own ordering state", () => {
    const clock = manualClock();
    const builder = createIdentifierProvider().asNative((native) => native.withClock(clock));
    expect(builder.create().generate("timestampSequenceId")).toBe(
      builder.create().generate("timestampSequenceId"),
    );
  });
});

describe("randomId options", () => {
  const provider = createIdentifierProvider().asNative().create();
  const generate = provider.generate as (kind: string, options?: unknown) => string;

  test.each([
    [null, new TypeError('"randomId" options must be an object, not null')],
    [21, new TypeError('"randomId" options must be an object, not number')],
    [{ length: "21" }, new TypeError("length must be a number, not string")],
    [{ length: 0 }, new RangeError("length must be a safe integer of at least 1, not 0")],
    [{ length: 2.5 }, new RangeError("length must be a safe integer of at least 1, not 2.5")],
    [{ alphabet: 7 }, new TypeError("alphabet must be a string, not number")],
    [
      { alphabet: "a" },
      new RangeError('alphabet needs at least 2 characters, all different, not "a"'),
    ],
    [
      { alphabet: "aba" },
      new RangeError('alphabet needs at least 2 characters, all different, not "aba"'),
    ],
  ])("%o is refused", (options, error) => {
    expect(() => generate("randomId", options)).toThrow(error);
  });
});

describe("builder errors", () => {
  const asNative = (configure: unknown) => () =>
    createIdentifierProvider().asNative(configure as () => never);

  test("not a function", () => {
    expect(asNative(5)).toThrow(
      new TypeError("asNative() takes a function, e.g. (native) => native.withClock(clock)"),
    );
  });

  test("a function returning something else", () => {
    expect(asNative(() => undefined)).toThrow(
      new TypeError(
        "asNative() needs its function to return what it was given, e.g. (native) => native.withClock(clock)",
      ),
    );
  });

  test("an overflow behavior without a clock", () => {
    expect(
      asNative((native: { withMillisecondOverflow(b: string): unknown }) =>
        native.withMillisecondOverflow("advance"),
      ),
    ).toThrow(
      new TypeError(
        'asNative(): withMillisecondOverflow() applies to "uuid7" and "ulid", which need withClock() too',
      ),
    );
  });

  test("an unknown kind", () => {
    const generate = createIdentifierProvider().asNative().create().generate as (
      kind: unknown,
    ) => string;
    expect(() => generate("toString")).toThrow(
      new TypeError('This provider offers "uuid4", "nanoId" and "randomId", not "toString"'),
    );
    expect(() => generate(7)).toThrow(
      new TypeError('This provider offers "uuid4", "nanoId" and "randomId", not 7'),
    );
  });

  test("a runtime without crypto.getRandomValues fails at create()", () => {
    vi.stubGlobal("crypto", undefined);
    try {
      expect(() => createIdentifierProvider().asNative().create()).toThrow(TypeError);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

test("options changed once configure returned don't change the builder", () => {
  let late = (): void => {};
  const builder = createIdentifierProvider().asNative((native) => {
    const options = native.withClock(manualClock(1));
    late = () => {
      options.withClock(manualClock(2));
    };
    return options;
  });
  late();
  expect(builder.create().generate("uuid7")).toMatch(/^00000000-0001-/);
});
