#!/usr/bin/env node
import { loginWithPkce } from "../src/oauth.mjs";
import { startStdioServer } from "../src/server.mjs";

const cmd = process.argv[2];
if (cmd === "auth") {
  loginWithPkce()
    .then((res) => {
      process.stdout.write(`Signed in to Google Workspace (status: ${res.status}).\n`);
    })
    .catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    });
} else {
  startStdioServer();
}
