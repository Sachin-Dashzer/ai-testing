// The Money tab's in/out split and amount, read straight out of the legacy Desk script.
// Guards the one thing that can silently break: tasks added before the "+ Money" form have no
// `out` field, so isOut must still fall back to reading the title.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../../client/public/legacy/desk.js", import.meta.url), "utf8");
const line = (name) => {
  const m = src.match(new RegExp("^const " + name + "=.*$", "m"));
  assert.ok(m, name + " is gone from desk.js");
  return m[0];
};
const { isOut, amtOf } = new Function(line("isOut") + "\n" + line("amtOf") + "\nreturn {isOut,amtOf};")();

test("Money: direction comes from the form's own field, and from the title for older tasks", () => {
  // added by the "+ Money" form – the stored field decides, whatever the title says
  assert.equal(isOut({ out: true, title: "Pay Himanshu – site advance" }), true);
  assert.equal(isOut({ out: false, title: "Pay Explore – audit fee" }), false, "explicit field wins over the title");
  // older tasks and WhatsApp tasks – unchanged title heuristic
  assert.equal(isOut({ title: "Pay Himanshu – site advance" }), true);
  assert.equal(isOut({ title: "Recover from Explore – audit fee" }), false);
  assert.equal(isOut({ title: "Transfer the FNS refund" }), true);
});

test("Money: the amount is the stored figure, or read off the title when there is none", () => {
  assert.equal(amtOf({ amt: 40000, area: "Money", title: "Recover from Explore" }), 40000);
  assert.equal(amtOf({ area: "Money", title: "Recover ₹40,000 from Explore" }), 40000);
  assert.equal(amtOf({ area: "Money", title: "Recover ₹2 lakh from Explore" }), 200000);
  assert.equal(amtOf({ area: "Money", title: "Recover 50k from Explore" }), 50000);
  assert.equal(amtOf({ area: "EPC", title: "Call Rajnish ₹40,000" }), 0, "only money areas read the title");
});
