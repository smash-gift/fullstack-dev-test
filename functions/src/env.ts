import fs from "node:fs";
import path from "node:path";

const SECRET_FILES = [".secret.local", ".env"];

export function applyEnvText(text: string, env: NodeJS.ProcessEnv): void {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    if (!env[key]) env[key] = value;
  }
}

export function loadLocalSecrets(): void {
  const directory = path.resolve(__dirname, "..");
  for (const name of SECRET_FILES) {
    const file = path.join(directory, name);
    if (!fs.existsSync(file)) continue;
    applyEnvText(fs.readFileSync(file, "utf8"), process.env);
  }
}
