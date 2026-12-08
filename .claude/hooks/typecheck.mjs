// Stop hook: when TypeScript files changed, the turn cannot end until `npm run typecheck` passes.
// Exit code 2 sends the compiler output back to Claude as the reason to keep working.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const isWindows = process.platform === "win32";

// Before phase 1 sets up the workspace there is nothing to check.
if (!existsSync(join(root, "package.json")) || !existsSync(join(root, "node_modules"))) process.exit(0);

const changed = spawnSync("git", ["status", "--porcelain", "--", "*.ts", "*.tsx"], {
  cwd: root,
  encoding: "utf8",
});
if (changed.status !== 0 || !changed.stdout.trim()) process.exit(0);

const result = spawnSync("npm", ["run", "typecheck", "--silent"], {
  cwd: root,
  encoding: "utf8",
  shell: isWindows,
});

if (result.status !== 0) {
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().slice(0, 8000);
  process.stderr.write(`Typecheck failed. Fix these errors before finishing:\n${output}\n`);
  process.exit(2);
}
process.exit(0);
