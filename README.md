# o4 MCP Servers

First-party MCP servers maintained by Open4rena for ecosystems without an official vendor MCP endpoint.

## Packages

- [`packages/mcp-google-workspace`](./packages/mcp-google-workspace) — `@open4rena/mcp-google-workspace` (zero-dependency Node 20+ ESM stdio MCP for Gmail, Calendar, Drive, Docs, and Sheets with Google OAuth 2.0 PKCE).
- [`packages/mcp-microsoft-365`](./packages/mcp-microsoft-365) — `@open4rena/mcp-microsoft-365` (zero-dependency Node 20+ ESM stdio MCP for Outlook Mail/Calendar, OneDrive, and Teams with Microsoft Entra ID OAuth 2.0 PKCE).
- [`macos/o4-mcp-macos`](./macos/o4-mcp-macos) — Native Swift 6 macOS binary using EventKit and Contacts directly (zero shell, zero AppleScript).

## Shared Token Store

OAuth tokens are stored with `0600` permissions under `~/.o4/mcp-oauth/` (overridable via `O4_MCP_OAUTH_DIR`), never inside `.mcp.json` or logs.
