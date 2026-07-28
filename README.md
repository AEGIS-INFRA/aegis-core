# aegis-core

The shared detection and moderation engine used by all AEGIS products. Open source, local-first: all inference runs on-device by default.

## Overview

`aegis-core` evaluates advertising and promotional content against rule-based
policies and AI signal outputs, returning a consistent moderation outcome:
`allow`, `label`, `blur`, `block`, `escalate`, or `report`.

This repository is the engine. The integration SDK that embeds it ships
separately as `@aegis/sdk`.

## Packages

Listed in pipeline order.

| Package | Description |
|---|---|
| `@aegis-core/shared-types` | Core interfaces and types used across all packages |
| `@aegis-core/safety-taxonomy` | Harm category definitions and risk tier mappings; canonical source of `HarmCategory` |
| `@aegis-core/text-signals` | Text-based content detectors |
| `@aegis-core/image-signals` | Image-based content detectors |
| `@aegis-core/domain-reputation` | Domain and URL risk lookup |
| `@aegis-core/risk-scoring` | Hosts detection modules, fuses their results into a risk score |
| `@aegis-core/rules` | Declarative rule definitions and default ruleset |
| `@aegis-core/policy-engine` | Maps risk to a binding moderation decision |
| `@aegis-core/explainability` | Generates human-readable reasons for moderation decisions |

## Getting Started

```bash
npm install
npm run build
npm test
```

## Documentation

- [Wiki](https://github.com/AEGIS-INFRA/.github/wiki) — architecture, contracts, and component deep-dives
- [docs/architecture](./docs/architecture) — system design and decision records

## License

MIT
