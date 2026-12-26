import { describe, test } from "vite-plus/test";
import {
  createIdentifierProvider as createDrivenProvider,
  type IIdentifierGenerator,
  type IRandomByteGenerator,
  type ITimestampClock,
} from "../src/deterministic.ts";
import { createIdentifierProvider } from "../src/index.ts";

/** Ids per benchmark iteration: one id takes too little time to measure on its own. */
const BATCH = 1000;

const MS = 1_734_815_980_000;

/**
 * A clock moving one millisecond every 100 reads, like a busy service: most ids share their
 * millisecond, some start a new one. Not `Date.now()`, whose system call would dominate the
 * measurement and make it depend on how fast the machine runs.
 */
function steppingClock(): ITimestampClock {
  let reads = 0;
  return { timestampNow: () => MS + Math.floor(reads++ / 100) };
}

/** A cheap xorshift32 byte source, so driven benchmarks measure the library rather than the source. */
function xorshiftSource(seed = 0x9e3779b9): IRandomByteGenerator {
  let state = seed;
  return {
    generateBytes({ length }) {
      const bytes = new Uint8Array(length);
      for (let index = 0; index < length; index++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        bytes[index] = state & 0xff;
      }
      return bytes;
    },
  };
}

/** A benchmark name and the call generating one id. */
type Case = readonly [name: string, run: () => string];

/** The kinds that draw random words, which both modes offer. */
const randomCases = (provider: IIdentifierGenerator): Case[] => [
  ["uuid4", () => provider.generate("uuid4")],
  ["uuid7", () => provider.generate("uuid7")],
  ["ulid", () => provider.generate("ulid")],
  ["nanoId", () => provider.generate("nanoId")],
  ["randomId", () => provider.generate("randomId")],
];

/** Generates `BATCH` ids; returns the last one, so the engine cannot drop the work. */
const generate = (run: () => string) => (): string => {
  let id = "";
  for (let index = 0; index < BATCH; index++) id = run();
  return id;
};

describe("native provider", () => {
  const provider = createIdentifierProvider()
    .asNative((native) => native.withClock(steppingClock()))
    .create();
  const cases: Case[] = [
    ...randomCases(provider),
    [
      "randomId with a 36-character alphabet",
      () =>
        provider.generate("randomId", {
          length: 32,
          alphabet: "0123456789abcdefghijklmnopqrstuvwxyz",
        }),
    ],
    ["timestampSequenceId", () => provider.generate("timestampSequenceId")],
  ];

  test("generate", async ({ bench }) => {
    await bench.compare(...cases.map(([name, run]) => bench(name, generate(run))));
  });

  test("create", async ({ bench }) => {
    await bench("create a provider", () =>
      createIdentifierProvider()
        .asNative((native) => native.withClock(steppingClock()))
        .create()).run();
  });
});

describe("driven provider", () => {
  const provider = createDrivenProvider()
    .asDrivenBy((drive) => drive.withClock(steppingClock()).withRandomSource(xorshiftSource()))
    .create();
  const cases = randomCases(provider);

  test("generate", async ({ bench }) => {
    await bench.compare(...cases.map(([name, run]) => bench(name, generate(run))));
  });
});
