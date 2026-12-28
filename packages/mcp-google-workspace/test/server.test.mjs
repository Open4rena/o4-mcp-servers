import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPkcePair, createState, deleteToken, loadToken, saveToken, tokenFilePath, tokenStatus, verifyState } from "../src/oauth.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(__dirname, "..", "bin", "cli.mjs");

test("PKCE S256 and constant-time state helpers work", () => {
  const { verifier, challenge } = createPkcePair();
  assert.ok(verifier.length >= 43);
  assert.ok(challenge.length >= 43);
  assert.notEqual(verifier, challenge);
  const st = createState();
  assert.equal(verifyState(st, st), true);
  assert.equal(verifyState(st, `${st}x`), false);
  assert.equal(verifyState(st, "wrong"), false);
});

test("token store saves with 0600 permissions, loads, and deletes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "o4-gw-oauth-"));
  try {
    saveToken({ access_token: "tok-test", refresh_token: "ref-test", expires_at_ms: Date.now() + 3600_000 }, dir);
    const stat = fs.statSync(tokenFilePath(dir));
    assert.equal(stat.mode & 0o777, 0o600);
    assert.equal(loadToken(dir).access_token, "tok-test");
    assert.equal(tokenStatus(dir).status, "connected");
    assert.equal(deleteToken(dir), true);
    assert.equal(tokenStatus(dir).status, "needs_auth");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("stdio JSON-RPC initialize, tools/list, and auth_status respond cleanly", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "o4-gw-stdio-"));
  try {
    const child = spawn(process.execPath, [CLI], {
      env: { ...process.env, O4_MCP_OAUTH_DIR: dir },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "auth_status", arguments: {} } })}\n`);
    child.stdin.end();
    await new Promise((resolve) => child.once("close", resolve));

    const lines = out.trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].result.serverInfo.name, "o4-mcp-google-workspace");
    assert.ok(lines[1].result.tools.length >= 14);
    assert.equal(lines[2].result.isError, false);
    assert.equal(JSON.parse(lines[2].result.content[0].text).status, "needs_auth");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
