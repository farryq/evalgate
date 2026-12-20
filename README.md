# evalgate

[![npm version](https://img.shields.io/npm/v/@farryq/evalgate.svg)](https://www.npmjs.com/package/@farryq/evalgate)
[![CI](https://github.com/farryq/evalgate/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/evalgate/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency **declarative Go/No-Go release gate for AI Agent & LLM eval suites** — checks `passRatePct`, `jsonValidPct`, `p95LatencyMs`, `totalCostUsd`, `hallucinations`, and `injectionFailures` in CI with Markdown PR tables.

## Quick Start

```bash
# Generate a default evalgate.json policy
npx @farryq/evalgate init

# Gate a metrics JSON or JSONL eval run in CI
npx @farryq/evalgate runs.jsonl --policy evalgate.json --ci --markdown

# Run built-in demo
npx @farryq/evalgate --demo --markdown
```

## GitHub Actions

```yaml
- uses: farryq/evalgate@v0.1.0
  with:
    metrics: runs.jsonl
    policy: evalgate.json
    markdown-summary: "true"
```

## License

MIT © farryq
