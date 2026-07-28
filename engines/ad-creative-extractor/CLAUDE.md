# CLAUDE.md — Ad Creative Extractor

This is the AI context file for `engines/ad-creative-extractor`.

## How to orient yourself

1. Read `PROGRESS.md` (this directory) to find the **current ticket** and open blockers.
2. Read the master roadmap at `docs/project-plan/Ad_Creative_Extractor_Roadmap.md` for the full spec — §1–§8 (what/why/architecture/decisions/contracts/principles/agreement) and §10–§13 (execution plan, dependency graph, repo layout, glossary).
3. Run `git log --oneline -10` to see what has already shipped.

## Source of truth split

| File | Owns |
|---|---|
| `docs/project-plan/Ad_Creative_Extractor_Roadmap.md` | Static spec: decisions D1–D6, data contracts, engineering principles, working agreement, full execution plan |
| `PROGRESS.md` (this dir) | Mutable state: current ticket pointer, ticket checklist, session log, open blockers |

**Never duplicate content between the two.** Progress updates go in `PROGRESS.md` only.

## Key rules (from the roadmap — do not relitigate)

- **D1:** In-page SDK — cross-origin iframe pixels are inaccessible; record as unavailable, never fake.
- **D2:** Consumer-agnostic — no imports from scoring/policy/AEGIS packages.
- **D4:** Thresholds are config-driven (`detection.adLikelihoodThreshold`, default `0.40`).
- **D5:** Exactly 6 `accessMode` values and 6 `snapshotType` values — no aliases.
- **D6:** No visual-capture library bundled; `captureScreenshot` defaults `false`.

## Commands

```bash
npm run check      # typecheck + tests (gate for every commit)
npm run test       # vitest only
npm run typecheck  # tsc --noEmit
npm run build      # dist/ (ESM + CJS + d.ts)
```

## Working method

- One ticket (or one sub-step) per session. Don't wander into adjacent tickets.
- Every commit must pass `npm run check`. Never commit red.
- Commit format: `type[scope]: summary` — e.g. `feat[contracts]: add AdCandidate interface`. Square brackets, not parentheses.
- End of session: update `PROGRESS.md`, then commit the doc update as `docs[progress]: …`.
