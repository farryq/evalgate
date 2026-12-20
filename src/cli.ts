import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_POLICY,
  evaluateGate,
  metricsFromJsonl,
  renderGateHtml,
  renderGateJunitXml,
  renderGateMarkdown,
  renderGateTerminal,
  type EvalGatePolicy,
  type EvalMetrics,
} from "./gate.js";

function argVal(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function numVal(args: string[], flag: string): number | undefined {
  const raw = argVal(args, flag);
  return raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : undefined;
}

function writeOrPrint(content: string, outPath?: string): void {
  if (outPath) {
    const dest = path.resolve(outPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content + "\n", "utf8");
    console.log(`Wrote evalgate report to ${outPath}`);
  } else {
    console.log(content);
  }
}

function loadMetrics(filePath: string): EvalMetrics {
  const raw = fs.readFileSync(path.resolve(filePath), "utf8").trim();
  if (filePath.endsWith(".jsonl")) {
    const rows = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    return metricsFromJsonl(rows);
  }
  const parsed = JSON.parse(raw) as EvalMetrics | Array<Record<string, unknown>>;
  return Array.isArray(parsed) ? metricsFromJsonl(parsed) : parsed;
}

const CI_WORKFLOW_TEMPLATE = `name: evalgate

on:
  pull_request:
  push:
    branches: [main, master]

jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npx -y @farryq/evalgate@0.3.0 evals/runs.jsonl --policy evalgate.json --ci --markdown >> "$GITHUB_STEP_SUMMARY"
`;

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    console.log(`evalgate v0.3.0 — Declarative Go/No-Go release gate for AI Agent & LLM eval suites

Usage:
  evalgate <metrics.json|runs.jsonl> [--policy evalgate.json] [--min-pass-rate 90] [--min-json-valid 98] [--max-p95-ms 2500] [--max-cost-usd 5] [--ci] [--markdown] [--junit] [--html <report.html>] [--out <file>] [--json]
  evalgate init [--out evalgate.json]
  evalgate --init-ci [dir]
  evalgate --demo [--ci] [--markdown] [--junit] [--html <report.html>] [--json]`);
    return;
  }

  if (args.includes("--init-ci")) {
    const target = args.find((a) => !a.startsWith("-")) ?? ".";
    const wfDest = path.resolve(target, ".github", "workflows", "evalgate.yml");
    fs.mkdirSync(path.dirname(wfDest), { recursive: true });
    fs.writeFileSync(wfDest, CI_WORKFLOW_TEMPLATE, "utf8");
    console.log(`Wrote GitHub Actions workflow at ${path.relative(process.cwd(), wfDest)}`);
    return;
  }

  const outPath = argVal(args, "--out");
  const htmlPath = argVal(args, "--html");
  if (args[0] === "init") {
    writeOrPrint(JSON.stringify(DEFAULT_POLICY, null, 2), outPath ?? "evalgate.json");
    return;
  }

  const policyPath = argVal(args, "--policy");
  const basePolicy: EvalGatePolicy = policyPath
    ? (JSON.parse(fs.readFileSync(path.resolve(policyPath), "utf8")) as EvalGatePolicy)
    : { ...DEFAULT_POLICY };

  const policy: EvalGatePolicy = {
    ...basePolicy,
    ...(numVal(args, "--min-pass-rate") !== undefined ? { minPassRatePct: numVal(args, "--min-pass-rate") } : {}),
    ...(numVal(args, "--min-json-valid") !== undefined ? { minJsonValidPct: numVal(args, "--min-json-valid") } : {}),
    ...(numVal(args, "--max-p95-ms") !== undefined ? { maxP95LatencyMs: numVal(args, "--max-p95-ms") } : {}),
    ...(numVal(args, "--max-cost-usd") !== undefined ? { maxTotalCostUsd: numVal(args, "--max-cost-usd") } : {}),
  };

  let metrics: EvalMetrics;
  if (args.includes("--demo")) {
    metrics = {
      passRatePct: 92.5,
      jsonValidPct: 99.0,
      p95LatencyMs: 2840,
      totalCostUsd: 1.42,
      hallucinations: 0,
      injectionFailures: 1,
      sampleCount: 120,
    };
  } else {
    const flagsWithValues = new Set(["--policy", "--min-pass-rate", "--min-json-valid", "--max-p95-ms", "--max-cost-usd", "--out", "--html"]);
    const fileArg = args.find((a, i) => !a.startsWith("-") && !flagsWithValues.has(args[i - 1] ?? ""));
    if (!fileArg) {
      console.error("Error: provide <metrics.json|runs.jsonl>, `init`, or --demo");
      process.exitCode = 2;
      return;
    }
    metrics = loadMetrics(fileArg);
  }

  const report = evaluateGate(metrics, policy);
  if (htmlPath) {
    writeOrPrint(renderGateHtml(report), htmlPath);
  } else {
    writeOrPrint(
      args.includes("--json")
        ? JSON.stringify(report, null, 2)
        : args.includes("--junit")
          ? renderGateJunitXml(report)
          : args.includes("--markdown")
            ? renderGateMarkdown(report)
            : renderGateTerminal(report),
      outPath
    );
  }

  if (args.includes("--ci") && report.decision === "NO-GO") {
    process.exitCode = 1;
  }
}

main();
