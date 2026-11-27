import test from "node:test";
import assert from "node:assert/strict";
import { matchReply } from "../src/lib/matcher.js";

const T = [
  { code: "T100", title: "Collaboration clinic data", next: "Share data for all collaboration clinics", open: true },
  { code: "T101", title: "Incentive data", next: "Share incentive data – who gets what", open: true },
  { code: "T102", title: "Patient journey data", next: "Share patient journey data", open: true },
  { code: "T103", title: "Month-wise P&L", next: "Prepare and share month-wise P&L", open: true },
];
const m = (t, tasks = T) => matchReply(t, tasks);

test("positions", () => {
  assert.deepEqual(m("1 done"), { kind: "closed", codes: ["T100"], reason: "matched" });
  assert.deepEqual(m("1 and 3 done sir").codes, ["T100", "T102"]);
  assert.deepEqual(m("2,4 ho gaya").codes, ["T101", "T103"]);
});
test("codes", () => assert.deepEqual(m("T101 done").codes, ["T101"]));
test("all done", () => {
  assert.equal(m("all done sir").codes.length, 4);
  assert.equal(m("sab ho gaya").codes.length, 4);
});
test("keywords", () => assert.deepEqual(m("patient journey data shared").codes, ["T102"]));
test("single task message", () => assert.deepEqual(m("done", [T[0]]).codes, ["T100"]));
test("plain done on multi list goes to review", () => assert.equal(m("done").kind, "review"));
test("unfinished goes to review", () => {
  assert.equal(m("will send tomorrow").kind, "review");
  assert.equal(m("1 done, 2 will send tomorrow").kind, "review");
  assert.equal(m("pls call").kind, "review");
});
test("amounts and dates are not positions", () => {
  assert.equal(m("paid ₹15,500 on 2 Dec").kind, "review");
});
test("no text = review", () => assert.equal(m("").kind, "review"));
test("already closed = ignored", () => {
  const t = T.map((x, i) => ({ ...x, open: i !== 0 }));
  assert.equal(m("1 done", t).kind, "ignored");
});
