import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createOpenAiProvider } from "./llm/openai-provider.js";

const config = loadConfig();

const app = buildApp({
  llm: createOpenAiProvider({ apiKey: config.openAiApiKey, model: config.openAiModel }),
  apiKey: config.internalApiKey,
  logger: true,
});

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
