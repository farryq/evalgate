import { describe, expect, it } from "vitest";
import { evaluateGate, renderGateHtml, renderGateJunitXml } from "../src/gate.js";

describe("evalgate v0.2.0 JUnit & HTML exporters", () => {
  it("emits valid JUnit XML with failure nodes for NO-GO checks", () => {
    const report = evaluateGate({ passRatePct: 80, p95LatencyMs: 3000, hallucinations: 1 });
    const xml = renderGateJunitXml(report);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<testsuite name="evalgate"');
    expect(xml).toContain("<failure message=");
  });

  it("renders a self-contained dark-mode HTML Go/No-Go dashboard", () => {
    const report = evaluateGate({ passRatePct: 95, jsonValidPct: 100 });
    const html = renderGateHtml(report);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("evalgate AI Release Gate");
    expect(html).toContain("GO —");
  });
});
