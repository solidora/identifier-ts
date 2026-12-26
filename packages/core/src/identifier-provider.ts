import {
  nanoIdGenerator,
  randomIdGenerator,
  timestampSequenceIdGenerator,
  ulidGenerator,
  uuid4Generator,
  uuid7Generator,
  type Generator,
  type Generators,
} from "./generators.ts";
import type { IdentifierKind, ITimestampClock, MillisecondOverflowBehavior } from "./types.ts";
import { identifierKinds, listKinds } from "./validation.ts";
import type { IWordSource } from "./words.ts";

/** The sources a provider generates from; the kinds it offers follow from which are set. */
export interface ISources {
  clock: ITimestampClock | undefined;
  words: IWordSource | undefined;
  overflow: MillisecondOverflowBehavior;
}

/** The generators the set sources allow. */
export function generatorsFor({ clock, words, overflow }: ISources): Generators {
  const generators: Generators = {};
  if (words) {
    generators.uuid4 = uuid4Generator(words);
    generators.nanoId = nanoIdGenerator(words);
    generators.randomId = randomIdGenerator(words);
  }
  if (clock) {
    generators.timestampSequenceId = timestampSequenceIdGenerator(clock);
    if (words) {
      generators.uuid7 = uuid7Generator(clock, words, overflow);
      generators.ulid = ulidGenerator(clock, words, overflow);
    }
  }
  return generators;
}

/** Generates through one generator per offered kind. */
export class IdentifierProvider {
  readonly generate: (kind: IdentifierKind, options?: unknown) => string;

  constructor(generators: Generators) {
    const offered = new Map<unknown, Generator>(
      identifierKinds.flatMap((kind) => {
        const generator = generators[kind];
        return generator ? [[kind, generator] as const] : [];
      }),
    );
    const offeredKinds = listKinds([...offered.keys()] as string[]);
    this.generate = (kind, options) => {
      const generator = offered.get(kind);
      if (generator === undefined) {
        throw new TypeError(
          `This provider offers ${offeredKinds}, not ${typeof kind === "string" ? JSON.stringify(kind) : String(kind)}`,
        );
      }
      return generator(options);
    };
  }
}
