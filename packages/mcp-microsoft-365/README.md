# @open4rena/mcp-microsoft-365

Zero-dependency Node 20+ ESM stdio MCP connector for Microsoft 365 (Outlook Mail & Calendar, OneDrive, Teams) via Microsoft Graph v1.0.

## Environment

- `MS365_CLIENT_ID` (required): Microsoft Entra ID public client app ID (with `http://127.0.0.1` redirect URI).
- `MS365_TENANT_ID` (optional): Defaults to `common`.
- `O4_MCP_OAUTH_DIR` (optional): Overrides `~/.o4/mcp-oauth` token directory.

## Commands

- `o4-mcp-microsoft-365` — Run stdio MCP server.
- `o4-mcp-microsoft-365 auth` — Run interactive browser OAuth 2.0 PKCE sign-in.
