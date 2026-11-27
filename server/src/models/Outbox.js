import mongoose from "mongoose";

/** Every task message sent from the business number, with the task codes it carried, in order. */
const OutboxSchema = new mongoose.Schema(
  {
    messageId: { type: String, index: true }, // WhatsApp wamid of the message that carried the list
    phone: { type: String, required: true, index: true },
    name: String,
    text: String,
    taskCodes: { type: [String], default: [] },
    kind: { type: String, enum: ["new", "reminder", "chase", "owner", "other"], default: "other" },
    // Done / Working / Remark reply buttons under a single-task message (kept so a held message is released with them)
    buttons: { type: [{ _id: false, id: String, title: String }], default: [] },
    usedTemplate: { type: Boolean, default: false },
    // When the 24-hour window was closed, the template goes first and the full list waits here
    pending: { type: Boolean, default: false },
    templateMessageId: String,
    sentAt: Date,
    error: String,
  },
  { timestamps: true }
);

OutboxSchema.index({ phone: 1, createdAt: -1 });

export const Outbox = mongoose.model("Outbox", OutboxSchema);
