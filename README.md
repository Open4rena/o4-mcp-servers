# o4 MCP Servers

First-party MCP servers maintained by Open4rena for ecosystems without an official vendor MCP endpoint.

## Packages

- [`packages/mcp-google-workspace`](./packages/mcp-google-workspace) — `@open4rena/mcp-google-workspace` (zero-dependency Node 20+ ESM stdio MCP for Gmail, Calendar, Drive, Docs, and Sheets with Google OAuth 2.0 PKCE).
- [`packages/mcp-microsoft-365`](./packages/mcp-microsoft-365) — `@open4rena/mcp-microsoft-365` (zero-dependency Node 20+ ESM stdio MCP for Outlook Mail/Calendar, OneDrive, and Teams with Microsoft Entra ID OAuth 2.0 PKCE).
- [`macos/o4-mcp-macos`](./macos/o4-mcp-macos) — Native Swift 6 macOS binary using EventKit and Contacts directly (zero shell, zero AppleScript; bundled directly inside `o4 Desktop.app`).

## Running Directly via GitHub Releases (No npm Registry Needed)

```bash
npx -y --package=https://github.com/Open4rena/o4-mcp-servers/releases/download/v0.1.0/open4rena-mcp-google-workspace-0.1.0.tgz o4-mcp-google-workspace
npx -y --package=https://github.com/Open4rena/o4-mcp-servers/releases/download/v0.1.0/open4rena-mcp-microsoft-365-0.1.0.tgz o4-mcp-microsoft-365
```

## Shared Token Store

OAuth tokens are stored with `0600` permissions under `~/.o4/mcp-oauth/` (overridable via `O4_MCP_OAUTH_DIR`), never inside `.mcp.json` or logs.
