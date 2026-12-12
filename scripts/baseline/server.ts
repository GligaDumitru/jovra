import { spawn } from "node:child_process";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

import { E2E_BASE_URL, E2E_PORT } from "../../e2e/env";
import { serverEnv } from "../../e2e/server-env";

const START_TIMEOUT_MS = 60_000;

function canConnect(host: string) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect({ port: E2E_PORT, host });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

export async function assertPortFree() {
  if ((await canConnect("127.0.0.1")) || (await canConnect("::1"))) {
    throw new Error(
      `Something is already listening on port ${E2E_PORT}. Stop it first, so the numbers come from this build.`,
    );
  }
}

export async function startServer() {
  await assertPortFree();
  // Its own process group: the wrapper starts npx, which starts next, and
  // stopping only the wrapper can leave next holding the port.
  const child = spawn(process.execPath, ["e2e/run-filtered-server.mjs"], {
    env: { ...process.env, ...serverEnv },
    stdio: "inherit",
    detached: true,
  });

  const stop = async () => {
    if (child.pid === undefined || child.exitCode !== null) {
      return;
    }
    const exited = new Promise((resolve) => child.once("exit", resolve));
    process.kill(-child.pid, "SIGTERM");
    await Promise.race([exited, sleep(10_000)]);
  };

  // A detached group doesn't get the terminal's Ctrl+C.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => void stop().finally(() => process.exit(1)));
  }

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The server exited during startup (exit code ${child.exitCode}).`);
    }
    const ready = await fetch(E2E_BASE_URL).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) {
      return stop;
    }
    await sleep(500);
  }
  await stop();
  throw new Error(`The server did not answer within ${START_TIMEOUT_MS / 1000} seconds.`);
}
