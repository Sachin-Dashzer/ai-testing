#!/usr/bin/env node
/**
 * Splits the single-file Ankit Desk (the claude.ai artifact's index.html) into the three files
 * the React host loads:  client/public/legacy/desk.css, desk-body.html, desk.js
 *
 * Usage:  node scripts/sync-legacy.mjs path/to/index.html
 * Run it whenever Desk is updated on claude.ai, then rebuild the client.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) {
  console.error("Usage: node scripts/sync-legacy.mjs path/to/index.html");
  process.exit(1);
}
const html = fs.readFileSync(src, "utf8");
const css = html.match(/<style>([\s\S]*?)<\/style>/);
const body = html.match(/<body>([\s\S]*?)<script>/);
const js = html.match(/<script>([\s\S]*)<\/script>\s*<\/body>/);
if (!css || !body || !js) {
  console.error("Could not find <style>, <body> or the main <script> in " + src);
  process.exit(1);
}
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/public/legacy");
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "desk.css"), css[1].trim() + "\n");
fs.writeFileSync(path.join(out, "desk-body.html"), body[1].trim() + "\n");
fs.writeFileSync(path.join(out, "desk.js"), js[1].trim() + "\n");
console.log(`Wrote desk.css (${css[1].length} chars), desk-body.html (${body[1].length}), desk.js (${js[1].length}) to ${out}`);
