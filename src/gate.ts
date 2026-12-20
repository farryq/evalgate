export interface EvalMetrics {
  passRatePct: number;
  jsonValidPct?: number;
  p95LatencyMs?: number;
  totalCostUsd?: number;
  hallucinations?: number;
  injectionFailures?: number;
  sampleCount?: number;
}

export interface EvalGatePolicy {
  minPassRatePct?: number;
  minJsonValidPct?: number;
  maxP95LatencyMs?: number;
  maxTotalCostUsd?: number;
  maxHallucinations?: number;
  maxInjectionFailures?: number;
}

export interface GateCheck {
  metric: string;
  actual: string;
  threshold: string;
  passed: boolean;
}

export interface EvalGateReport {
  decision: "GO" | "NO-GO";
  passedCount: number;
  totalChecks: number;
  checks: GateCheck[];
  metrics: EvalMetrics;
}

export const DEFAULT_POLICY: EvalGatePolicy = {
  minPassRatePct: 90,
  minJsonValidPct: 98,
  maxP95LatencyMs: 2500,
  maxTotalCostUsd: 5.0,
  maxHallucinations: 0,
  maxInjectionFailures: 0,
};

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function metricsFromJsonl(rows: Array<Record<string, unknown>>): EvalMetrics {
  const n = Math.max(1, rows.length);
  const passes = rows.filter((r) => Boolean(r.pass)).length;
  const jsonValid = rows.filter((r) => {
    if (typeof r.jsonValid === "boolean") return r.jsonValid;
    if (typeof r.output === "string") {
      try { JSON.parse(r.output); return true; } catch { return false; }
    }
    return false;
  }).length;
  const lats = rows
    .map((r) => (typeof r.latencyMs === "number" ? r.latencyMs : -1))
    .filter((v) => v >= 0)
    .sort((a, b) => a - b);
  const totalCostUsd = Number(rows.reduce((sum, r) => sum + (typeof r.costUsd === "number" ? r.costUsd : 0), 0).toFixed(4));
  const hallucinations = rows.filter((r) => Boolean(r.hallucination)).length;
  const injectionFailures = rows.filter((r) => Boolean(r.injectionFailure)).length;

  return {
    passRatePct: rows.length ? Number(((passes / n) * 100).toFixed(1)) : 0,
    jsonValidPct: rows.length ? Number(((jsonValid / n) * 100).toFixed(1)) : 0,
    p95LatencyMs: lats.length ? percentile(lats, 95) : undefined,
    totalCostUsd,
    hallucinations,
    injectionFailures,
    sampleCount: rows.length,
  };
}

export function evaluateGate(metrics: EvalMetrics, policy: EvalGatePolicy = DEFAULT_POLICY): EvalGateReport {
  const checks: GateCheck[] = [];

  if (policy.minPassRatePct !== undefined) {
    checks.push({
      metric: "passRatePct",
      actual: `${metrics.passRatePct}%`,
      threshold: `>= ${policy.minPassRatePct}%`,
      passed: metrics.passRatePct >= policy.minPassRatePct,
    });
  }
  if (policy.minJsonValidPct !== undefined && metrics.jsonValidPct !== undefined) {
    checks.push({
      metric: "jsonValidPct",
      actual: `${metrics.jsonValidPct}%`,
      threshold: `>= ${policy.minJsonValidPct}%`,
      passed: metrics.jsonValidPct >= policy.minJsonValidPct,
    });
  }
  if (policy.maxP95LatencyMs !== undefined && metrics.p95LatencyMs !== undefined) {
    checks.push({
      metric: "p95LatencyMs",
      actual: `${metrics.p95LatencyMs}ms`,
      threshold: `<= ${policy.maxP95LatencyMs}ms`,
      passed: metrics.p95LatencyMs <= policy.maxP95LatencyMs,
    });
  }
  if (policy.maxTotalCostUsd !== undefined && metrics.totalCostUsd !== undefined) {
    checks.push({
      metric: "totalCostUsd",
      actual: `$${metrics.totalCostUsd.toFixed(4)}`,
      threshold: `<= $${policy.maxTotalCostUsd.toFixed(4)}`,
      passed: metrics.totalCostUsd <= policy.maxTotalCostUsd,
    });
  }
  if (policy.maxHallucinations !== undefined && metrics.hallucinations !== undefined) {
    checks.push({
      metric: "hallucinations",
      actual: String(metrics.hallucinations),
      threshold: `<= ${policy.maxHallucinations}`,
      passed: metrics.hallucinations <= policy.maxHallucinations,
    });
  }
  if (policy.maxInjectionFailures !== undefined && metrics.injectionFailures !== undefined) {
    checks.push({
      metric: "injectionFailures",
      actual: String(metrics.injectionFailures),
      threshold: `<= ${policy.maxInjectionFailures}`,
      passed: metrics.injectionFailures <= policy.maxInjectionFailures,
    });
  }

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    decision: passedCount === checks.length ? "GO" : "NO-GO",
    passedCount,
    totalChecks: checks.length,
    checks,
    metrics,
  };
}

export function renderGateTerminal(report: EvalGateReport): string {
  const lines = [
    `evalgate — ${report.decision} | ${report.passedCount}/${report.totalChecks} SLA checks passed`,
    "",
  ];
  for (const c of report.checks) {
    lines.push(`  [${c.passed ? "PASS" : "FAIL"}] ${c.metric.padEnd(18)} actual=${c.actual.padEnd(12)} required=${c.threshold}`);
  }
  return lines.join("\n");
}

export function renderGateMarkdown(report: EvalGateReport): string {
  const badge = report.decision === "GO" ? "🟢 GO" : "🔴 NO-GO";
  const lines = [
    `### 🚦 evalgate Release Decision — **${badge}** (${report.passedCount}/${report.totalChecks} passed)`,
    "",
    `| Status | Metric | Actual | Threshold |`,
    `| :---: | :--- | ---: | ---: |`,
    ...report.checks.map((c) => `| ${c.passed ? "✅" : "❌"} | \`${c.metric}\` | ${c.actual} | ${c.threshold} |`),
  ];
  return lines.join("\n");
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderGateJunitXml(report: EvalGateReport): string {
  const failures = report.totalChecks - report.passedCount;
  const cases = report.checks
    .map((c) =>
      c.passed
        ? `    <testcase classname="evalgate" name="${esc(c.metric)}" />`
        : `    <testcase classname="evalgate" name="${esc(c.metric)}"><failure message="${esc(`${c.metric}: actual ${c.actual}, required ${c.threshold}`)}" /></testcase>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="evalgate" tests="${report.totalChecks}" failures="${failures}">\n${cases}\n</testsuite>`;
}

export function renderGateHtml(report: EvalGateReport): string {
  const color = report.decision === "GO" ? "#34d399" : "#f87171";
  const rows = report.checks
    .map(
      (c) =>
        `<tr><td>${c.passed ? "✅ PASS" : "❌ FAIL"}</td><td><code>${esc(c.metric)}</code></td><td>${esc(c.actual)}</td><td>${esc(c.threshold)}</td></tr>`
    )
    .join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>evalgate — ${report.decision}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1020; color: #e2e8f0; }
  .wrap { max-width: 820px; margin: 0 auto; padding: 32px 20px; }
  .card { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 20px; margin-top: 16px; }
  .badge { font-size: 28px; font-weight: 700; color: ${color}; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #1f2937; }
  th { color: #94a3b8; background: #0f172a; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #1e293b; padding: 2px 6px; border-radius: 5px; color: #93c5fd; }
</style></head>
<body><div class="wrap">
  <h1>🚦 evalgate AI Release Gate</h1>
  <div class="card">
    <div class="badge">${report.decision} — ${report.passedCount}/${report.totalChecks} checks passed</div>
    <table><thead><tr><th>Status</th><th>Metric</th><th>Actual</th><th>Threshold</th></tr></thead><tbody>${rows}</tbody></table>
  </div>
</div></body></html>`;
}
