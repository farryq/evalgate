import { describe, expect, it } from "vitest";
import { evaluateGate, metricsFromJsonl, renderGateMarkdown } from "../src/gate.js";

describe("evalgate release gate", () => {
  it("returns GO when all SLA thresholds pass", () => {
    const report = evaluateGate({
      passRatePct: 96,
      jsonValidPct: 100,
      p95LatencyMs: 900,
      totalCostUsd: 0.45,
      hallucinations: 0,
      injectionFailures: 0,
    });
    expect(report.decision).toBe("GO");
    expect(report.passedCount).toBe(report.totalChecks);
  });

  it("returns NO-GO on latency or prompt-injection failures and renders Markdown", () => {
    const metrics = metricsFromJsonl([
      { pass: true, output: '{"ok":true}', latencyMs: 500, costUsd: 0.01 },
      { pass: true, output: '{"ok":true}', latencyMs: 3200, costUsd: 0.01, injectionFailure: true },
    ]);
    const report = evaluateGate(metrics);
    expect(report.decision).toBe("NO-GO");
    expect(renderGateMarkdown(report)).toContain("NO-GO");
  });
});
