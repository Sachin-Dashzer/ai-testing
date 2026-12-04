import mongoose from "mongoose";

/**
 * One generic document store, mirroring the collections Ankit Desk already uses:
 *   matters (tasks), events, posts, netev, netppl, replies, config (doc "main").
 * Keeping Desk's shape means the existing UI runs unchanged and data can be
 * imported straight from the claude.ai version.
 */
const DocSchema = new mongoose.Schema(
  {
    coll: { type: String, required: true, index: true },
    key: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 1 },
  },
  { timestamps: true, minimize: false }
);

DocSchema.index({ coll: 1, key: 1 }, { unique: true });
DocSchema.index({ coll: 1, "data.no": 1 });
DocSchema.index({ coll: 1, "data.status": 1 });

export const Doc = mongoose.model("Doc", DocSchema);

export const COLLECTIONS = new Set(["matters", "events", "posts", "netev", "netppl", "replies", "alerts", "config"]);
