# Try @solidora/identifier

- `native.ts`: the production provider. The ids change on every run.
- `deterministic.ts`: the test providers. The ids are the same on every run.
- `order.ts`: the application code both of them use.

Edit a file, then run it again in the terminal:

```bash
npm run native
npm run deterministic
```
