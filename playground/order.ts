import type { IIdentifierGenerator } from "@solidora/identifier";

// Your application code: it receives a provider and never knows which mode is behind it.
export function createOrder(identifiers: IIdentifierGenerator, item: string) {
  return { id: identifiers.generate("uuid7"), item };
}
