# anti-slop provenance

Source: https://github.com/dmmulroy/anti-slop

Reviewed revision: `c44ef22ca116d0ba62a3ff663a0bd13a3f3fa40b`, retrieved 2026-10-03.

Generic rules, helpers and their tests are vendored from that revision. Effect rules are excluded. The original MIT license is retained in `LICENSE`; the spacing dependency retains its separate license and provenance in `vendor/eslint-stylistic/`.

## Local decisions

- `no-reduce-accumulator-copy` is an error, complementing `oxc/no-accumulating-spread`.
- `no-array-filter-map` and `require-readable-spacing` are warnings.
- Known-value widening does not inspect arguments to type predicates. The upstream check flags legitimate narrowing of unions. Its dedicated helpers and assertions are omitted; a union-narrowing canary remains.
- Array annotations require unshadowed built-in `Array` or `ReadonlyArray` names. Local classes and imported collection types remain valid; canaries cover both.
- Named class expressions bind their private type name within the class, not the enclosing block. A dictionary canary protects the built-in `Record` outside that class.
- Runtime `typeof` existence probes are allowed only for identifiers compared with `"undefined"`. Member probes retain the boundary policy; `allowInTypeGuards` remains false by default.
- Third-party spacing implementation files are excluded from personal self-lint. Boundary and complexity exceptions in reviewed upstream parser internals are line-scoped with reasons.
- Spacing CLI tests invoke the local Oxlint executable without requiring pnpm.

Run `npm test` in `personal-lint`. It includes every generic rule test, spacing CLI autofix/idempotence checks, existing personal-rule tests and stop-hook integration tests. Preserve these adaptations when updating upstream.
