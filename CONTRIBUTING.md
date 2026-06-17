# Contributing to aegis-core

## Development Setup

```bash
npm install
npm run build
npm test
```

## Package Structure

Each package lives under `packages/` and follows this layout:

```
packages/<name>/
  src/
    index.ts      # public API
  package.json
  tsconfig.json
```

## Adding a New Package

1. Create the directory under `packages/`
2. Add `package.json` with name `@aegis-core/<name>`
3. Add `tsconfig.json` extending `../../tsconfig.base.json` with `composite: true`
4. Add the package path to the root `tsconfig.json` references
5. Export the public API from `src/index.ts`

## Dependency Order

Build dependencies flow bottom-up:

```
shared-types → safety-taxonomy → rules
                              → text-signals
                              → image-signals
                              → domain-reputation
                              → risk-scoring
                              → policy-engine
                              → explainability
```

Never introduce circular dependencies between packages.

## Commit Style

Use conventional commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:`.
