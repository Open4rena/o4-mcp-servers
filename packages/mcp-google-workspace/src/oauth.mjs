import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const DEFAULT_SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
];

const EXPIRY_SKEW_MS = 60_000;

export function oauthDir() {
  const override = process.env.O4_MCP_OAUTH_DIR?.trim();
  if (override) return override;
  return path.join(os.homedir(), ".o4", "mcp-oauth");
}

export function tokenFilePath(dir = oauthDir()) {
  return path.join(dir, "google-workspace.json");
}

export function createPkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function createState() {
  return crypto.randomBytes(24).toString("base64url");
}

export function verifyState(expected, actual) {
  if (typeof expected !== "string" || typeof actual !== "string") return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function saveToken(token, dir = oauthDir()) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dest = tokenFilePath(dir);
  const tmp = path.join(dir, `.google-workspace.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(token, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, dest);
  try {
    fs.chmodSync(dest, 0o600);
  } catch {
    // Best-effort on non-POSIX filesystems.
  }
  return dest;
}

export function loadToken(dir = oauthDir()) {
  try {
    const raw = fs.readFileSync(tokenFilePath(dir), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function deleteToken(dir = oauthDir()) {
  try {
    fs.unlinkSync(tokenFilePath(dir));
    return true;
  } catch (err) {
    if (err && err.code === "ENOENT") return false;
    throw err;
  }
}

export function tokenStatus(dir = oauthDir()) {
  const tok = loadToken(dir);
  if (!tok?.access_token) {
    return { status: "needs_auth", has_refresh_token: false, expires_at_unix: null, scope: null };
  }
  const expired = typeof tok.expires_at_ms === "number" && Date.now() + EXPIRY_SKEW_MS >= tok.expires_at_ms;
  return {
    status: expired ? "expired" : "connected",
    has_refresh_token: Boolean(tok.refresh_token),
    expires_at_unix: typeof tok.expires_at_ms === "number" ? Math.floor(tok.expires_at_ms / 1000) : null,
    scope: tok.scope ?? null,
  };
}

function openBrowser(url) {
  if (!url.startsWith("https://")) {
    throw new Error("Refusing to open non-HTTPS authorization URL");
  }
  if (process.platform === "darwin") {
    execFile("/usr/bin/open", [url], () => {});
  } else if (process.platform === "linux") {
    execFile("xdg-open", [url], () => {});
  }
}

function requireClientConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("GOOGLE_OAUTH_CLIENT_ID is not set. Configure a Google Cloud OAuth 2.0 Desktop client ID.");
  }
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || undefined;
  return { clientId, clientSecret };
}

export async function loginWithPkce({ scopes = DEFAULT_SCOPES, open = true, timeoutMs = 300_000 } = {}) {
  const { clientId, clientSecret } = requireClientConfig();
  const { verifier, challenge } = createPkcePair();
  const state = createState();

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    if (reqUrl.pathname !== "/callback") {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const err = reqUrl.searchParams.get("error");
    if (err) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h2>Google sign-in declined. You can close this tab.</h2>");
      rejectCode(new Error(`Google OAuth error: ${err}`));
      return;
    }
    const gotState = reqUrl.searchParams.get("state");
    if (!verifyState(state, gotState)) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h2>Invalid OAuth state.</h2>");
      rejectCode(new Error("OAuth state mismatch"));
      return;
    }
    const code = reqUrl.searchParams.get("code");
    if (!code) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h2>Missing authorization code.</h2>");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<h2>Signed in to Google Workspace for o4! You can close this tab.</h2>");
    resolveCode(code);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const addr = server.address();
  const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", scopes.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);

  const timer = setTimeout(() => {
    rejectCode(new Error("Google OAuth sign-in timed out"));
  }, timeoutMs);

  try {
    if (open) openBrowser(authUrl.toString());
    const code = await codePromise;
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    });
    if (clientSecret) body.set("client_secret", clientSecret);

    const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!resp.ok) {
      throw new Error(`Google token exchange failed with HTTP ${resp.status}`);
    }
    const data = await resp.json();
    const stored = {
      access_token: data.access_token,
      refresh_token: data.refresh_token ?? null,
      expires_at_ms: typeof data.expires_in === "number" ? Date.now() + data.expires_in * 1000 : null,
      scope: data.scope ?? scopes.join(" "),
      client_id: clientId,
    };
    saveToken(stored);
    return { status: "connected", scope: stored.scope, auth_url: authUrl.toString() };
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

export async function getValidAccessToken() {
  const tok = loadToken();
  if (!tok?.access_token) {
    throw new Error("Not signed in to Google Workspace. Run the auth_login tool or `o4-mcp-google-workspace auth`.");
  }
  const expired = typeof tok.expires_at_ms === "number" && Date.now() + EXPIRY_SKEW_MS >= tok.expires_at_ms;
  if (!expired) return tok.access_token;

  if (!tok.refresh_token) {
    throw new Error("Google Workspace token expired and no refresh token is stored. Sign in again.");
  }
  const { clientId, clientSecret } = requireClientConfig();
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tok.refresh_token,
    client_id: clientId,
  });
  if (clientSecret) body.set("client_secret", clientSecret);

  const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!resp.ok) {
    throw new Error(`Google token refresh failed with HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const updated = {
    ...tok,
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? tok.refresh_token,
    expires_at_ms: typeof data.expires_in === "number" ? Date.now() + data.expires_in * 1000 : tok.expires_at_ms,
    scope: data.scope ?? tok.scope,
  };
  saveToken(updated);
  return updated.access_token;
}
