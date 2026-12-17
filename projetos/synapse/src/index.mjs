import { createSynapseServer } from "./server.mjs";

const app = await createSynapseServer();
await app.start();

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
