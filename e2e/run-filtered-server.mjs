import { spawn } from "node:child_process";

// Playwright's webServer.stdout/stderr only accepts "pipe" or "ignore" — no
// way to filter selectively — so this wraps `next start` itself, filtering
// its output before Playwright ever sees it. See filtered-webserver-output.ts
// for which patterns are dropped and why: known-expected error blocks from
// specs that trigger them on purpose, so any other line that shows up here
// can be trusted as worth investigating instead of everyone having to
// remember which errors are "known noise."
const EXPECTED_NOISE = [
  /Failed to send verification email during registration/,
  /\[auth\]\[error\] CredentialsSignin/,
];

function filterStream(readable, writable) {
  let buffer = "";
  readable.on("data", (chunk) => {
    buffer += chunk.toString();
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const firstLine = block.split("\n")[0] ?? "";
      if (!EXPECTED_NOISE.some((pattern) => pattern.test(firstLine))) {
        writable.write(block + "\n\n");
      }
    }
  });
  readable.on("end", () => {
    const firstLine = buffer.split("\n")[0] ?? "";
    if (buffer && !EXPECTED_NOISE.some((pattern) => pattern.test(firstLine))) {
      writable.write(buffer);
    }
  });
}

const port = process.env.E2E_PORT ?? "3100";
const child = spawn("npx", ["next", "start", "-p", port], {
  env: process.env,
  stdio: ["inherit", "pipe", "pipe"],
});

filterStream(child.stdout, process.stdout);
filterStream(child.stderr, process.stderr);

child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => child.kill("SIGINT"));
