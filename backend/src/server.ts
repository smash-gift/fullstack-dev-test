import "dotenv/config";
import { createApp } from "./app.js";
import { createOpenAiProvider } from "./openai.js";

const port = Number(process.env.PORT || 4000);
const server = createApp(createOpenAiProvider());

server.listen(port, () => {
  console.log(`Backend ready at http://localhost:${port}`);
});
