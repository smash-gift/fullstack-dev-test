import "dotenv/config";
import { createApp } from "./app.js";
import { createGeminiProvider } from "./gemini.js";
import { createFileHistoryStore } from "./history.js";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT || 4000);
const historyFile = fileURLToPath(new URL("../data/history.json", import.meta.url));
const server = createApp(createGeminiProvider(), undefined, createFileHistoryStore(historyFile));

server.listen(port, () => {
  console.log(`Backend ready at http://localhost:${port}`);
});
