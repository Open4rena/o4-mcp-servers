import readline from "node:readline";
import { deleteToken, getValidAccessToken, loginWithPkce, tokenStatus } from "./oauth.mjs";

const PROTOCOL_VERSION = "2024-11-05";
const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

export const TOOLS = [
  {
    name: "auth_status",
    description: "Check Microsoft 365 OAuth sign-in status.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "auth_login",
    description: "Start interactive Microsoft Entra ID OAuth 2.0 PKCE sign-in in the browser.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "auth_logout",
    description: "Delete stored Microsoft 365 OAuth tokens from ~/.o4/mcp-oauth/.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "outlook_list_messages",
    description: "List Outlook messages from the user's mailbox.",
    inputSchema: {
      type: "object",
      properties: {
        top: { type: "integer", default: 15 },
        search: { type: "string", description: "Optional KQL search string." },
      },
    },
  },
  {
    name: "outlook_get_message",
    description: "Get a single Outlook message by ID.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "outlook_create_draft",
    description: "Create an Outlook draft email (does not send).",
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
    name: "outlook_list_events",
    description: "List Outlook calendar events in an ISO-8601 window.",
    inputSchema: {
      type: "object",
      properties: {
        start_iso: { type: "string" },
        end_iso: { type: "string" },
        top: { type: "integer", default: 25 },
      },
    },
  },
  {
    name: "outlook_create_event",
    description: "Create an Outlook calendar event.",
    inputSchema: {
      type: "object",
      properties: {
        subject: { type: "string" },
        start_iso: { type: "string" },
        end_iso: { type: "string" },
        time_zone: { type: "string", default: "UTC" },
        body: { type: "string" },
      },
      required: ["subject", "start_iso", "end_iso"],
    },
  },
  {
    name: "onedrive_search",
    description: "Search files in OneDrive/SharePoint.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "onedrive_list_children",
    description: "List children in a OneDrive folder (defaults to root).",
    inputSchema: {
      type: "object",
      properties: { item_id: { type: "string" } },
    },
  },
  {
    name: "teams_list_joined",
    description: "List Microsoft Teams the user has joined.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "teams_list_channels",
    description: "List channels inside a Microsoft Team.",
    inputSchema: {
      type: "object",
      properties: { team_id: { type: "string" } },
      required: ["team_id"],
    },
  },
  {
    name: "teams_list_messages",
    description: "List recent messages in a Microsoft Teams channel.",
    inputSchema: {
      type: "object",
      properties: {
        team_id: { type: "string" },
        channel_id: { type: "string" },
        top: { type: "integer", default: 20 },
      },
      required: ["team_id", "channel_id"],
    },
  },
];

async function graphFetch(endpoint, options = {}) {
  const token = await getValidAccessToken();
  const url = endpoint.startsWith("https://") ? endpoint : `${GRAPH_BASE}${endpoint}`;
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
    throw new Error(`Microsoft Graph error HTTP ${resp.status} for ${new URL(url).pathname}`);
  }
  return resp.json();
}

export async function callTool(name, args = {}) {
  switch (name) {
    case "auth_status":
      return tokenStatus();
    case "auth_login":
      return loginWithPkce();
    case "auth_logout":
      return { removed: deleteToken() };
    case "outlook_list_messages": {
      const top = Math.min(Math.max(Number(args.top ?? 15), 1), 50);
      const url = new URL(`${GRAPH_BASE}/me/messages`);
      url.searchParams.set("$top", String(top));
      url.searchParams.set("$select", "id,subject,from,receivedDateTime,isRead,bodyPreview");
      if (args.search) url.searchParams.set("$search", `"${String(args.search).replace(/"/g, "")}"`);
      return graphFetch(url.toString());
    }
    case "outlook_get_message":
      return graphFetch(`/me/messages/${encodeURIComponent(args.id)}`);
    case "outlook_create_draft":
      return graphFetch("/me/messages", {
        method: "POST",
        body: JSON.stringify({
          subject: args.subject,
          body: { contentType: "Text", content: args.body },
          toRecipients: [{ emailAddress: { address: args.to } }],
        }),
      });
    case "outlook_list_events": {
      const top = Math.min(Math.max(Number(args.top ?? 25), 1), 100);
      if (args.start_iso && args.end_iso) {
        const url = new URL(`${GRAPH_BASE}/me/calendarView`);
        url.searchParams.set("startDateTime", args.start_iso);
        url.searchParams.set("endDateTime", args.end_iso);
        url.searchParams.set("$top", String(top));
        return graphFetch(url.toString());
      }
      const url = new URL(`${GRAPH_BASE}/me/events`);
      url.searchParams.set("$top", String(top));
      return graphFetch(url.toString());
    }
    case "outlook_create_event":
      return graphFetch("/me/events", {
        method: "POST",
        body: JSON.stringify({
          subject: args.subject,
          body: args.body ? { contentType: "Text", content: args.body } : undefined,
          start: { dateTime: args.start_iso, timeZone: args.time_zone ?? "UTC" },
          end: { dateTime: args.end_iso, timeZone: args.time_zone ?? "UTC" },
        }),
      });
    case "onedrive_search":
      return graphFetch(`/me/drive/root/search(q='${encodeURIComponent(String(args.query ?? ""))}')`);
    case "onedrive_list_children": {
      const item = args.item_id ? `/me/drive/items/${encodeURIComponent(args.item_id)}/children` : "/me/drive/root/children";
      return graphFetch(item);
    }
    case "teams_list_joined":
      return graphFetch("/me/joinedTeams");
    case "teams_list_channels":
      return graphFetch(`/teams/${encodeURIComponent(args.team_id)}/channels`);
    case "teams_list_messages": {
      const top = Math.min(Math.max(Number(args.top ?? 20), 1), 50);
      return graphFetch(
        `/teams/${encodeURIComponent(args.team_id)}/channels/${encodeURIComponent(args.channel_id)}/messages?$top=${top}`,
      );
    }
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
        serverInfo: { name: "o4-mcp-microsoft-365", version: "0.1.0" },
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
