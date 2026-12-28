import readline from "node:readline";
import { deleteToken, getValidAccessToken, loginWithPkce, tokenStatus } from "./oauth.mjs";

const PROTOCOL_VERSION = "2024-11-05";

export const TOOLS = [
  {
    name: "auth_status",
    description: "Check Google Workspace OAuth sign-in status.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "auth_login",
    description: "Start interactive Google OAuth 2.0 PKCE sign-in in the browser.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "auth_logout",
    description: "Delete stored Google Workspace OAuth tokens from ~/.o4/mcp-oauth/.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "gmail_search",
    description: "Search Gmail messages using Gmail query syntax.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Gmail search query (e.g. 'is:unread newer_than:2d')." },
        max_results: { type: "integer", description: "Max messages to return (1-50).", default: 10 },
      },
      required: ["query"],
    },
  },
  {
    name: "gmail_get_message",
    description: "Fetch a single Gmail message by ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        format: { type: "string", enum: ["metadata", "full", "minimal"], default: "metadata" },
      },
      required: ["id"],
    },
  },
  {
    name: "gmail_list_labels",
    description: "List Gmail labels in the user's mailbox.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "gmail_create_draft",
    description: "Create a Gmail draft email (does not send).",
    inputSchema: {
      type: "object",
      properties: {
        to: { type: "string" },
        subject: { type: "string" },
        body: { type: "string" },
      },
      required: ["to", "subject", "body"],
    },
  },
  {
    name: "calendar_list_calendars",
    description: "List calendars accessible to the user.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "calendar_list_events",
    description: "List Google Calendar events in an ISO-8601 time window.",
    inputSchema: {
      type: "object",
      properties: {
        calendar_id: { type: "string", default: "primary" },
        time_min: { type: "string", description: "RFC3339 start timestamp." },
        time_max: { type: "string", description: "RFC3339 end timestamp." },
        max_results: { type: "integer", default: 25 },
      },
    },
  },
  {
    name: "calendar_create_event",
    description: "Create a Google Calendar event.",
    inputSchema: {
      type: "object",
      properties: {
        calendar_id: { type: "string", default: "primary" },
        summary: { type: "string" },
        description: { type: "string" },
        start_iso: { type: "string" },
        end_iso: { type: "string" },
        attendees: { type: "array", items: { type: "string" } },
      },
      required: ["summary", "start_iso", "end_iso"],
    },
  },
  {
    name: "drive_search",
    description: "Search Google Drive files using Drive query syntax or plain name.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        page_size: { type: "integer", default: 20 },
      },
      required: ["query"],
    },
  },
  {
    name: "drive_get_file_metadata",
    description: "Get Google Drive metadata for a file ID.",
    inputSchema: {
      type: "object",
      properties: { file_id: { type: "string" } },
      required: ["file_id"],
    },
  },
  {
    name: "docs_get_document",
    description: "Fetch a Google Docs document JSON structure by document ID.",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string" } },
      required: ["document_id"],
    },
  },
  {
    name: "sheets_get_values",
    description: "Read cell values from a Google Sheet range (A1 notation).",
    inputSchema: {
      type: "object",
      properties: {
        spreadsheet_id: { type: "string" },
        range: { type: "string" },
      },
      required: ["spreadsheet_id", "range"],
    },
  },
];

async function googleFetch(url, options = {}) {
  const token = await getValidAccessToken();
  const resp = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  if (!resp.ok) {
    throw new Error(`Google API error HTTP ${resp.status} for ${new URL(url).pathname}`);
  }
  return resp.json();
}

function encodeRawEmail({ to, subject, body }) {
  const cleanHeader = (v) => String(v).replace(/[\r\n]+/g, " ").trim();
  const mime = [`To: ${cleanHeader(to)}`, `Subject: ${cleanHeader(subject)}`, "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n");
  return Buffer.from(mime, "utf8").toString("base64url");
}

export async function callTool(name, args = {}) {
  switch (name) {
    case "auth_status":
      return tokenStatus();
    case "auth_login":
      return loginWithPkce();
    case "auth_logout":
      return { removed: deleteToken() };
    case "gmail_search": {
      const max = Math.min(Math.max(Number(args.max_results ?? 10), 1), 50);
      const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
      url.searchParams.set("q", String(args.query ?? ""));
      url.searchParams.set("maxResults", String(max));
      return googleFetch(url.toString());
    }
    case "gmail_get_message": {
      const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(args.id)}`);
      url.searchParams.set("format", args.format ?? "metadata");
      return googleFetch(url.toString());
    }
    case "gmail_list_labels":
      return googleFetch("https://gmail.googleapis.com/gmail/v1/users/me/labels");
    case "gmail_create_draft":
      return googleFetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
        method: "POST",
        body: JSON.stringify({ message: { raw: encodeRawEmail(args) } }),
      });
    case "calendar_list_calendars":
      return googleFetch("https://www.googleapis.com/calendar/v3/users/me/calendarList");
    case "calendar_list_events": {
      const calId = encodeURIComponent(args.calendar_id ?? "primary");
      const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${calId}/events`);
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("orderBy", "startTime");
      url.searchParams.set("maxResults", String(Math.min(Math.max(Number(args.max_results ?? 25), 1), 100)));
      if (args.time_min) url.searchParams.set("timeMin", args.time_min);
      if (args.time_max) url.searchParams.set("timeMax", args.time_max);
      return googleFetch(url.toString());
    }
    case "calendar_create_event": {
      const calId = encodeURIComponent(args.calendar_id ?? "primary");
      const payload = {
        summary: args.summary,
        description: args.description,
        start: { dateTime: args.start_iso },
        end: { dateTime: args.end_iso },
        attendees: Array.isArray(args.attendees) ? args.attendees.map((email) => ({ email })) : undefined,
      };
      return googleFetch(`https://www.googleapis.com/calendar/v3/calendars/${calId}/events`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    case "drive_search": {
      const q = String(args.query ?? "").trim();
      const driveQ = q.includes("=") || q.includes(" contains ") ? q : `name contains '${q.replace(/'/g, "\\'")}' and trashed = false`;
      const url = new URL("https://www.googleapis.com/drive/v3/files");
      url.searchParams.set("q", driveQ);
      url.searchParams.set("pageSize", String(Math.min(Math.max(Number(args.page_size ?? 20), 1), 100)));
      url.searchParams.set("fields", "files(id,name,mimeType,modifiedTime,webViewLink)");
      return googleFetch(url.toString());
    }
    case "drive_get_file_metadata": {
      const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(args.file_id)}`);
      url.searchParams.set("fields", "id,name,mimeType,size,modifiedTime,owners,webViewLink");
      return googleFetch(url.toString());
    }
    case "docs_get_document":
      return googleFetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(args.document_id)}`);
    case "sheets_get_values":
      return googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(args.spreadsheet_id)}/values/${encodeURIComponent(args.range)}`,
      );
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function handleJsonRpc(msg) {
  const { id, method, params } = msg ?? {};
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "o4-mcp-google-workspace", version: "0.1.0" },
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    try {
      const data = await callTool(params?.name, params?.arguments ?? {});
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          isError: false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
          isError: true,
        },
      };
    }
  }
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      return;
    }
    const resp = await handleJsonRpc(parsed);
    if (resp) {
      process.stdout.write(`${JSON.stringify(resp)}\n`);
    }
  });
}
