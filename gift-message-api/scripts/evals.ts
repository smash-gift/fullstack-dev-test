import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { createGenerator } from '../src/composition-root.js';
import { loadConfig } from '../src/config/load-config.js';
import { params } from '../src/config/params.js';
import { formatReport, runEvals } from './eval-runner.js';
import dataset from './evals.dataset.json' with { type: 'json' };
import { applyParamDefaults } from './param-defaults.js';

applyParamDefaults(process.env, Object.values(params));
const config = loadConfig();
const generator = createGenerator(config.llm);
const runs = z.coerce
  .number()
  .int()
  .positive()
  .parse(process.env.EVALS_RUNS ?? 3);

const report = await runEvals(generator, dataset, {
  runs,
  attemptTimeoutMs: config.suggestMessages.attemptTimeoutMs,
  clock: { now: () => Date.now() },
  pricing: config.suggestMessages.pricing,
});

const folder = join(import.meta.dirname, 'evals-results');
const file = join(folder, `${report.promptVersion}.json`);
await mkdir(folder, { recursive: true });
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${formatReport(report)}\nSaved to ${file}\n`);
