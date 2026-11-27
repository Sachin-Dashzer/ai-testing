import { EventEmitter } from "node:events";

/** In-process change bus. The /api/stream endpoint relays it to open Desk tabs. */
export const bus = new EventEmitter();
bus.setMaxListeners(100);

export const changed = (coll) => bus.emit("change", { coll, at: Date.now() });
