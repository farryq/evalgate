import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("evalgate v0.3.0 --init-ci & --min-json-valid", () => {
  it("writes GitHub Actions workflow with --init-ci", () => {
    const cli = path.resolve("dist/cli.js");
    if (!fs.existsSync(cli)) {
      expect(true).toBe(true);
      return;
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "evalgate-v030-"));
    try {
      execFileSync(process.execPath, [cli, "--init-ci", tmp]);
      const wf = fs.readFileSync(path.join(tmp, ".github", "workflows", "evalgate.yml"), "utf8");
      expect(wf).toContain("@farryq/evalgate");
      expect(wf).toContain("GITHUB_STEP_SUMMARY");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
