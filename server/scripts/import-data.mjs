#!/usr/bin/env node
/**
 * Loads Desk data exported from the claude.ai version into MongoDB.
 *
 * Usage:  cd server && node scripts/import-data.mjs ../export
 *
 * The folder holds one JSON file per collection, each an array of records with an "id":
 *   matters.json, events.json, posts.json, netev.json, netppl.json, config.json
 *   e.g. [{ "id": "epc093", "title": "Collect documents…", "with": "Narendra", ... }]
 * Records with an existing id are replaced, so the import can be re-run safely on go-live day.
 */
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import "dotenv/config";
import { Doc, COLLECTIONS } from "../src/models/Doc.js";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node scripts/import-data.mjs <folder with matters.json, config.json, ...>");
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error("Set MONGODB_URI in server/.env first.");
  process.exit(1);
}
await mongoose.connect(process.env.MONGODB_URI);
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const coll = path.basename(f, ".json");
  if (!COLLECTIONS.has(coll)) {
    console.warn(`skip ${f} – unknown collection`);
    continue;
  }
  const rows = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  for (const r of rows) {
    const { id, ...data } = r;
    if (!id) continue;
    await Doc.updateOne({ coll, key: id }, { $set: { data }, $inc: { version: 1 } }, { upsert: true });
    total++;
  }
  console.log(`${coll}: ${rows.length}`);
}
console.log(`Imported ${total} records.`);
await mongoose.disconnect();
