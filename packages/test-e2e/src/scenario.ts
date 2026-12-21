/*
 * Shared smoke checks: plain code, no test framework, so the same scenarios run on every runtime
 * and module format the package supports. Each scenario exports `done`, a promise settling once
 * its steps have run, as the shared runtime-floor workflow expects: Workers and browsers await
 * it; on Node, Bun and Deno a failed scenario leaves it rejected and unhandled, which exits
 * non-zero.
 */

export function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`smoke check failed: ${message}`);
}

/** Checks `run` throws an error of class `type`. */
export function checkThrows(
  run: () => unknown,
  type: abstract new (...args: never[]) => Error,
  what: string,
): void {
  let outcome: unknown;
  try {
    run();
  } catch (error) {
    outcome = error;
  }
  check(outcome instanceof type, `${what}: expected a ${type.name}, got ${String(outcome)}`);
}

/** Runs the steps in order, naming the failed step in its error: export the result as `done`. */
export async function scenario(steps: Record<string, () => void>): Promise<void> {
  for (const [name, step] of Object.entries(steps)) {
    try {
      await Promise.resolve().then(step);
    } catch (error) {
      throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  }
}

export const UUID7: RegExp =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const UUID4: RegExp =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const ULID: RegExp = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
