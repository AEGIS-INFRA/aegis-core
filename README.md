# aegis-core

The shared detection and moderation engine used by all AEGIS products.

## Overview

`aegis-core` evaluates content against rule-based policies and AI signal outputs, returning consistent moderation outcomes: `allow`, `label`, `blur`, `block`, or `report`.

## Packages

| Package | Description |
|---|---|
| `@aegis-core/shared-types` | Core interfaces and types used across all packages |
| `@aegis-core/safety-taxonomy` | Harm category definitions and risk tier mappings |
| `@aegis-core/rules` | Declarative rule definitions and default ruleset |
| `@aegis-core/policy-engine` | Evaluates content against rules to produce moderation outcomes |
| `@aegis-core/risk-scoring` | Aggregates signals into a numeric risk score |
| `@aegis-core/explainability` | Generates human-readable reasons for moderation decisions |
| `@aegis-core/text-signals` | Text-based content detectors |
| `@aegis-core/image-signals` | Image-based content detectors |
| `@aegis-core/domain-reputation` | Domain and URL risk lookup |

## Getting Started

```bash
npm install
npm run build
npm test
```

## Architecture

See [docs/architecture](./docs/architecture) for system design and decision records.

## License

MIT
