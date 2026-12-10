import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createOpenAiProvider } from "./llm/openai-provider.js";
import { createUnconfiguredProvider } from "./llm/unconfigured-provider.js";

const config = loadConfig();

const app = buildApp({
  llm: config.openAiApiKey
    ? createOpenAiProvider({ apiKey: config.openAiApiKey, model: config.openAiModel })
    : createUnconfiguredProvider(),
  apiKey: config.internalApiKey,
  logger: true,
});

if (!config.openAiApiKey) {
  app.log.warn("OPENAI_API_KEY is not set: every request gets fallback suggestions");
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
