# @open4rena/mcp-google-workspace

Zero-dependency Node 20+ ESM stdio MCP connector for Google Workspace (Gmail, Calendar, Drive, Docs, Sheets).

## Environment

- `GOOGLE_OAUTH_CLIENT_ID` (required): OAuth 2.0 Desktop app client ID from Google Cloud Console.
- `GOOGLE_OAUTH_CLIENT_SECRET` (optional): Client secret if your Google OAuth client requires one.
- `O4_MCP_OAUTH_DIR` (optional): Overrides `~/.o4/mcp-oauth` token directory.

## Commands

- `o4-mcp-google-workspace` — Run stdio MCP server.
- `o4-mcp-google-workspace auth` — Run interactive browser OAuth 2.0 PKCE sign-in.
