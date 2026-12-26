import { describe, expect, test } from "vite-plus/test";
import { createIdentifierProvider } from "../src/deterministic.ts";

const V7 = "0190a6e2-8c3b-7a51-9f2e-3c4d5e6f7a80";

describe("declared ids", () => {
  test("withFixed repeats, withSequence reads in order, per kind", () => {
    const provider = createIdentifierProvider()
      .asArranged((arrange) =>
        arrange
          .withFixed("ulid", "01HZX3Q8K4M2N7P9R5T6V8W0YZ")
          .withSequence("uuid7", [V7, "not even a uuid"], { whenExhausted: "cycle" })
          .withSequence("uuid4", ["first"])
          .withFixed("randomId", "abc")
          .withFixed("timestampSequenceId", "0-0"),
      )
      .create();
    expect(provider.generate("ulid")).toBe("01HZX3Q8K4M2N7P9R5T6V8W0YZ");
    expect(provider.generate("ulid")).toBe("01HZX3Q8K4M2N7P9R5T6V8W0YZ");
    expect([1, 2, 3].map(() => provider.generate("uuid7"))).toEqual([V7, "not even a uuid", V7]);
    expect(provider.generate("uuid4")).toBe("first");
    expect(() => provider.generate("uuid4")).toThrow(RangeError);
    expect(provider.generate("randomId", { length: 3 })).toBe("abc");
    expect(provider.generate("timestampSequenceId")).toBe("0-0");
  });

  test("per kind, the last declaration wins", () => {
    const provider = createIdentifierProvider()
      .asArranged((arrange) => arrange.withSequence("uuid7", ["a", "b"]).withFixed("uuid7", "c"))
      .create();
    expect(provider.generate("uuid7")).toBe("c");
  });

  test("the declared array is copied, and each create() starts again", () => {
    const ids = ["a", "b"];
    const builder = createIdentifierProvider().asArranged((arrange) =>
      arrange.withSequence("uuid7", ids),
    );
    ids[0] = "changed";
    expect(builder.create().generate("uuid7")).toBe("a");
    expect(builder.create().generate("uuid7")).toBe("a");
  });

  test("undeclared kinds are not offered", () => {
    const provider = createIdentifierProvider()
      .asArranged((arrange) => arrange.withFixed("uuid7", V7))
      .create();
    expect(() => (provider.generate as (kind: string) => string)("uuid4")).toThrow(
      new TypeError('This provider offers "uuid7", not "uuid4"'),
    );
  });

  test("randomId options are still checked", () => {
    const provider = createIdentifierProvider()
      .asArranged((arrange) => arrange.withFixed("randomId", "abc"))
      .create();
    expect(() => provider.generate("randomId", { length: 0 })).toThrow(RangeError);
  });
});

describe("builder errors", () => {
  type Arrange = Parameters<ReturnType<typeof createIdentifierProvider>["asArranged"]>[0];
  const asArranged = (arrange: unknown) => () =>
    createIdentifierProvider().asArranged(arrange as Arrange);
  const example = '(arrange) => arrange.withFixed("uuid7", id)';

  test("not a function, or returning something else, or declaring nothing", () => {
    expect(asArranged(undefined)).toThrow(
      new TypeError(`asArranged() takes a function, e.g. ${example}`),
    );
    expect(asArranged(() => null)).toThrow(
      new TypeError(`asArranged() needs its function to return what it was given, e.g. ${example}`),
    );
    expect(asArranged((arrange: unknown) => arrange)).toThrow(
      new TypeError(`asArranged() needs at least one declared kind, e.g. ${example}`),
    );
  });

  test("an unknown kind", () => {
    const kinds = '"uuid7", "uuid4", "ulid", "nanoId", "randomId" and "timestampSequenceId"';
    expect(
      asArranged((arrange: { withFixed(k: string, id: string): unknown }) =>
        arrange.withFixed("uuid1", "x"),
      ),
    ).toThrow(new TypeError(`withFixed() takes a kind of identifier: ${kinds}, not "uuid1"`));
    expect(
      asArranged((arrange: { withSequence(k: unknown, ids: string[]): unknown }) =>
        arrange.withSequence(undefined, []),
      ),
    ).toThrow(new TypeError(`withSequence() takes a kind of identifier: ${kinds}, not undefined`));
  });

  test("ids that are not strings", () => {
    expect(
      asArranged((arrange: { withFixed(k: string, id: unknown): unknown }) =>
        arrange.withFixed("ulid", 5),
      ),
    ).toThrow(new TypeError('A declared "ulid" id must be a string, not number'));
    expect(
      asArranged((arrange: { withSequence(k: string, ids: unknown[]): unknown }) =>
        arrange.withSequence("uuid4", ["a", null]),
      ),
    ).toThrow(new TypeError('A declared "uuid4" id must be a string, not object'));
  });

  test("core's sequence checks", () => {
    expect(
      asArranged((arrange: { withSequence(k: string, ids: string[], o: object): unknown }) =>
        arrange.withSequence("uuid4", [], { whenExhausted: "cycle" }),
      ),
    ).toThrow(RangeError);
  });
});
