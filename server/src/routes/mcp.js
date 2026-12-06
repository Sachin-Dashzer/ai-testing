import { Router } from "express";
import crypto from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { cfg } from "../config.js";
import * as conn from "../lib/connector.js";

/**
 * Remote MCP server so the claude.ai-hosted Ankit Desk (and Claude itself) can use the bot.
 * Add it in claude.ai as a custom connector with the URL:  PUBLIC_URL/mcp/<CONNECTOR_TOKEN>
 * The token in the path is the secret; keep the URL private.
 */
const asText = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj) }], structuredContent: obj });

function buildServer() {
  const s = new McpServer({ name: "ankit-desk-bot", version: "1.0.0" });

  s.registerTool(
    "send_tasks",
    {
      title: "Send tasks on WhatsApp",
      description:
        "Send one WhatsApp message from the business number to a team member, and remember which task codes it carried (in order) so replies like '1 done' can be matched.",
      inputSchema: {
        phone: z.string().optional().describe("Mobile with country code, digits only, e.g. 918766336592. Optional if name is in Desk's phone book."),
        name: z.string().describe("Team member's name as in Desk, e.g. Shalu"),
        text: z.string().describe("Full message text"),
        task_codes: z.array(z.string()).describe("Task codes in the order they appear in the message, e.g. [\"T100\",\"T101\"]"),
        kind: z.enum(["new", "reminder", "chase", "other"]).optional(),
      },
    },
    async (a) => {
      try {
        return asText(await conn.send_tasks(a));
      } catch (e) {
        return asText({ ok: false, error: e.message, code: e.code || "" });
      }
    }
  );

  s.registerTool(
    "list_replies",
    {
      title: "List WhatsApp replies",
      description: "Replies from team members not yet handled, oldest first, with the task codes of the message they refer to.",
      inputSchema: { status: z.enum(["new", "review", "all"]).optional(), limit: z.number().int().min(1).max(200).optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => asText(await conn.list_replies(a))
  );

  s.registerTool(
    "ack_replies",
    {
      title: "Acknowledge replies",
      description: "Mark replies as handled so they are not returned again. outcome: closed (tasks closed in Desk), review (left for Ankit) or ignored.",
      inputSchema: {
        acks: z.array(
          z.object({ reply_id: z.string(), outcome: z.enum(["closed", "review", "ignored"]), task_codes: z.array(z.string()).optional() })
        ),
      },
    },
    async (a) => asText(await conn.ack_replies({ acks: a.acks, close_here: false, by: "connector" }))
  );

  /* ---------- the Desk assistant (same brain as WhatsApp) ---------- */
  const safe = (fn) => async (a) => {
    try {
      return asText(await fn(a));
    } catch (e) {
      return asText({ ok: false, error: e.message });
    }
  };

  s.registerTool(
    "ask_desk",
    {
      title: "Tell Ankit's Desk assistant",
      description:
        "Give Ankit's Desk an instruction or question in plain words, exactly as Ankit would on WhatsApp: add tasks (for Ankit or a team member – team tasks are sent to them on WhatsApp), update / hand over / close / reopen tasks by code (T95, A12), put hearings and meetings on the calendar, or ask what is pending. Returns the assistant's reply.",
      inputSchema: { text: z.string().describe("e.g. 'Praveen to file Sudhir GST return by Friday, urgent' or 'T95 done' or 'what is late with Sachin?'") },
    },
    safe((a) => conn.assistant(a))
  );

  s.registerTool(
    "list_tasks",
    {
      title: "List Desk tasks",
      description: "Tasks in Ankit's Desk with their codes, owner, area, due date, priority and latest note.",
      inputSchema: { status: z.enum(["open", "done", "all"]).optional(), who: z.string().optional().describe("Team member name, or 'Ankit'") },
      annotations: { readOnlyHint: true },
    },
    safe((a) => conn.list_tasks(a))
  );

  s.registerTool(
    "add_task",
    {
      title: "Add a Desk task",
      description: "Add one task to Ankit's Desk. If 'who' is a team member and the server has WhatsApp, the task is sent to them at once.",
      inputSchema: {
        title: z.string().describe("At most 8 words, party first, e.g. 'Areeb – GST registration and fee'"),
        next: z.string().optional().describe("Next step, starting with a verb; keep every name, amount and date"),
        who: z.string().optional().describe("'Ankit' (default) or a team member's name"),
        kind: z.enum(["call", "effort"]).optional(),
        area: z.string().optional(),
        date: z.string().optional().describe("YYYY-MM-DD"),
        priority: z.enum(["P1", "P2"]).optional(),
        contact: z.string().optional(),
        amt: z.number().optional().describe("Rupee figure for a money task, plain digits; set area to 'Money'"),
      },
    },
    safe((a) => conn.add_task(a))
  );

  s.registerTool(
    "update_task",
    {
      title: "Update a Desk task",
      description: "Change one task by its code: close it (status done), reopen (open), hold, new date, hand over (who), new next step, priority, add a progress note, or delete.",
      inputSchema: {
        code: z.string().describe("Task code, e.g. T95 or A12"),
        status: z.enum(["done", "open", "hold"]).optional(),
        date: z.string().optional().describe("YYYY-MM-DD"),
        who: z.string().optional(),
        next: z.string().optional(),
        title: z.string().optional(),
        priority: z.enum(["P1", "P2"]).optional(),
        kind: z.enum(["call", "effort"]).optional(),
        note: z.string().optional(),
        hold_till: z.string().optional().describe("YYYY-MM-DD"),
        delete: z.boolean().optional(),
      },
    },
    safe((a) => conn.update_task(a))
  );

  s.registerTool(
    "add_event",
    {
      title: "Add to Desk calendar",
      description: "Put a hearing, meeting, visit, call, session or deadline on Ankit's Desk calendar.",
      inputSchema: {
        title: z.string(),
        date: z.string().describe("YYYY-MM-DD"),
        time: z.string().optional().describe("HH:MM, 24-hour"),
        type: z.enum(["Reminder", "Hearing", "Visit", "Meeting", "Session", "Deadline", "Call", "Personal"]).optional(),
        area: z.string().optional(),
        where: z.string().optional(),
        notes: z.string().optional(),
      },
    },
    safe((a) => conn.add_event(a))
  );
  return s;
}

const r = Router();

r.all("/:token", async (req, res) => {
  const ok =
    cfg.connectorToken &&
    req.params.token.length === cfg.connectorToken.length &&
    crypto.timingSafeEqual(Buffer.from(req.params.token), Buffer.from(cfg.connectorToken));
  if (!ok) return res.status(404).end();
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").end(); // stateless server: no GET stream
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error("[mcp]", e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});

export default r;
