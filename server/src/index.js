import mongoose from "mongoose";
import { cfg, checkConfig } from "./config.js";
import { createApp } from "./app.js";
import { startScheduler } from "./lib/scheduler.js";

checkConfig();

if (process.env.DESK_MEMORY_DB === "1") {
  console.warn("DESK_MEMORY_DB=1 – demo mode: tasks are kept in memory only and lost on restart. WhatsApp replies need MongoDB.");
} else {
  await mongoose.connect(cfg.mongoUri);
  console.log("MongoDB connected");
}

const app = createApp();
app.listen(cfg.port, () => {
  console.log(`Ankit Desk server on :${cfg.port}`);
  if (cfg.publicUrl) {
    console.log(`  App:      ${cfg.publicUrl}/`);
    console.log(`  Webhook:  ${cfg.publicUrl}/whatsapp/webhook`);
    if (cfg.connectorToken) console.log(`  MCP:      ${cfg.publicUrl}/mcp/<CONNECTOR_TOKEN>`);
  }
  startScheduler();
});
