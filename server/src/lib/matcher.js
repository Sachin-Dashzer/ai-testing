/**
 * Reads a team member's WhatsApp reply and decides which tasks it closes.
 * Same rules as the spec "Ankit Desk – WhatsApp Reply Automation":
 *   positions ("1 and 3 done"), task codes ("T95 done"), "all done",
 *   or two+ words from one task's title/next step – always with a "done" word.
 * Anything unclear returns { kind: "review" } so Ankit decides.
 */

const DONE_WORDS =
  /\b(done|completed?|shared|sent|submitted|filed|paid|deposited|ho gaya|ho gya|hogaya|kar diya|kr diya|kardiya|finished)\b/i;
const NOT_DONE =
  /\b(not done|will (send|share|do|complete)|tomorrow|kal|pending|in progress|working on|call me|pls call|please call|not yet|abhi nahi|\?)/i;
const ALL_DONE =
  /\ball\b.{0,20}\b(done|completed?|shared|sent)\b|\b(done|completed?)\b.{0,10}\ball\b|sab (ho gaya|ho gya|kar diya|done)/i;

const words = (t) => (String(t || "").toLowerCase().match(/[a-z₹0-9]{4,}/g) || []);

/**
 * @param {string} text  reply text
 * @param {Array<{code:string,title:string,next?:string,open:boolean}>} tasks  the list the reply refers to, in message order
 * @returns {{kind:"closed"|"review"|"ignored", codes:string[], reason:string}}
 */
export function matchReply(text, tasks) {
  const t = String(text || "").toLowerCase().trim();
  const openTasks = tasks.filter((x) => x.open);
  if (!t) return { kind: "review", codes: [], reason: "no text (file or photo)" };
  if (!tasks.length) return { kind: "review", codes: [], reason: "no task list to match against" };

  const hasDone = DONE_WORDS.test(t);
  const hits = new Set();

  // 1. Task codes anywhere in the text (T95, A101)
  for (const x of tasks) {
    if (x.code && new RegExp("\\b" + x.code.toLowerCase() + "\\b").test(t)) hits.add(x.code);
  }

  // 2. "all done" / "done" on a one-task message
  if (ALL_DONE.test(t)) tasks.forEach((x) => hits.add(x.code));
  else if (tasks.length === 1 && hasDone && !NOT_DONE.test(t)) hits.add(tasks[0].code);

  // 3. Positions – only with a done word, and never digits that are part of an amount or a date
  if (hasDone) {
    const cleaned = t
      .replace(/₹\s?[\d,.]+/g, " ")
      .replace(/\b\d{1,2}\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, " ")
      .replace(/\b[at]\d+\b/g, " ");
    const nums = cleaned.match(/(?<![\d.])\d{1,2}(?![\d.])/g) || [];
    for (const n of nums) {
      const i = Number(n) - 1;
      if (i >= 0 && i < tasks.length) hits.add(tasks[i].code);
    }
    // 4. Keywords – two or more distinctive words from one task
    // Only words that belong to one task count, so "data" or "share" common to all tasks does not match everything.
    if (!hits.size) {
      const sets = tasks.map((x) => new Set(words(x.title + " " + (x.next || ""))));
      tasks.forEach((x, i) => {
        const own = [...sets[i]].filter((w) => sets.every((s, j) => j === i || !s.has(w)));
        if (own.filter((w) => t.includes(w)).length >= 2) hits.add(x.code);
      });
    }
  }

  const codes = [...hits].filter((c) => openTasks.some((x) => x.code === c));
  if (NOT_DONE.test(t) && !ALL_DONE.test(t)) return { kind: "review", codes, reason: "reply sounds unfinished" };
  if (!hasDone && !hits.size) return { kind: "review", codes: [], reason: "no done word" };
  if (!codes.length) {
    if ([...hits].length) return { kind: "ignored", codes: [], reason: "already closed" };
    return { kind: "review", codes: [], reason: "could not tell which task" };
  }
  return { kind: "closed", codes, reason: "matched" };
}
