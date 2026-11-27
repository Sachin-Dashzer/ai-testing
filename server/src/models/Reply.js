import mongoose from "mongoose";

/** Every inbound WhatsApp message from a team member. */
const ReplySchema = new mongoose.Schema(
  {
    wamid: { type: String, required: true, unique: true }, // de-duplicates webhook retries
    phone: { type: String, required: true, index: true },
    name: String,
    text: { type: String, default: "" },
    media: { type: [String], default: [] },
    voice: { type: Boolean, default: false }, // text is a transcribed voice note
    button: { type: String, default: "" }, // id of a tapped reply button, e.g. "st:T95:done"
    receivedAt: { type: Date, default: Date.now },
    quotedMessageId: String,
    quotedTaskCodes: { type: [String], default: [] },
    lastSentTaskCodes: { type: [String], default: [] },
    status: { type: String, enum: ["new", "closed", "noted", "review", "ignored"], default: "new", index: true },
    ackCodes: { type: [String], default: [] },
    ackedAt: Date,
    ackedBy: { type: String, enum: ["server", "desk", "connector", ""], default: "" },
  },
  { timestamps: true }
);

// Keep replies for 90 days
ReplySchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export const Reply = mongoose.model("Reply", ReplySchema);
