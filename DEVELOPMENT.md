# Developing @solidora/identifier

How to work on this repository: setup, commands, and what a change here has to keep true.
The rules shared by every solidora repository (reporting issues, branch and commit
conventions, pull requests, releases) are in the organization's
[CONTRIBUTING.md](https://github.com/solidora/.github/blob/main/CONTRIBUTING.md), and
vulnerabilities are reported as its
[SECURITY.md](https://github.com/solidora/.github/blob/main/SECURITY.md) describes.

## Setup

Requires [Vite+](https://viteplus.dev/) (`vp`) and [Deno](https://deno.com/) in the PATH. Vite+
downloads the pinned package manager ([Bun](https://bun.com/)) and a compatible
[Node.js](https://nodejs.org/) on its own.

```bash
git clone https://github.com/solidora/identifier-ts.git
cd identifier-ts
vp install
```

## Development Commands

| Command                  | What it does                                                                      |
| ------------------------ | --------------------------------------------------------------------------------- |
| `vp test`                | Run all tests                                                                     |
| `vp run build`           | Build every package                                                               |
| `vp check`               | Format, lint, and type-check                                                      |
| `vp run verify-packages` | Pack every publishable package and check the tarball (needs a build first)        |
| `vp run fallow`          | Analyze code quality from the coverage report                                     |
| `vp run ready`           | The full local gate: build, check, verify, e2e, TypeScript floor, tests, mutation |

## Local gate

Before pushing, run `vp run ready`. Commit scopes are the package folder names, e.g.
`feat(core): ...`.

## Identifier algorithms

Native ids draw every random bit from `crypto.getRandomValues` through `@solidora/random`'s
`cryptoRandomSource`: keep it that way, RFC 9562 asks for a CSPRNG. The word layout of each kind
(which bits of which 32-bit word go where, the same-millisecond step, the overflow rule) is pinned
by the golden values in `packages/core/test/driven.test.ts`: changing an output is a breaking
change for every driven test that stored one.
