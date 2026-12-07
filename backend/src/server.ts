import "dotenv/config";
import { createApp } from "./app.js";
import { createGeminiProvider } from "./gemini.js";

const port = Number(process.env.PORT || 4000);
const server = createApp(createGeminiProvider());

server.listen(port, () => {
  console.log(`Backend ready at http://localhost:${port}`);
});
