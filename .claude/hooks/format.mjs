// PostToolUse hook: format the file Claude just edited with the repo's Prettier.
// Never blocks: formatting problems must not stop the session.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";

const FORMATTABLE = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".css", ".md", ".yaml", ".yml"]);

let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  try {
    const event = JSON.parse(input || "{}");
    const filePath = event?.tool_input?.file_path;
    const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    const prettier = join(root, "node_modules", ".bin", process.platform === "win32" ? "prettier.cmd" : "prettier");

    if (!filePath || !FORMATTABLE.has(extname(filePath)) || !existsSync(prettier)) process.exit(0);

    spawnSync(prettier, ["--write", "--log-level", "warn", filePath], {
      cwd: root,
      stdio: "ignore",
      shell: process.platform === "win32",
    });
  } catch {
    // ignore: formatting is best effort
  }
  process.exit(0);
});
