import { type ChildProcess, spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { once } from "node:events";

import { type APIRequestContext, expect, type PlaywrightWorkerArgs, test } from "@playwright/test";

import { E2E_PORT } from "./env";
import {
  accountById,
  accountsByEmail,
  connectAccounts,
  createAccount,
  disconnectAccounts,
  storedToken,
  uniqueEmail,
} from "./fixtures/accounts";
import { serverEnv } from "./server-env";

// A whole GitHub sign-in, callback included. It needs a server of its own, on
// the same build, because GitHub is called from the server: the one every
// other spec uses would reach the real thing. See fixtures/github-stub.mjs.

const PORT = E2E_PORT + 1;
const BASE_URL = `http://localhost:${PORT}`;

let server: ChildProcess;
let output = "";

// A process killed by a signal has no exit code.
const stopped = () => server.exitCode !== null || server.signalCode !== null;

// One server and one log, so in order in one worker.
test.describe.configure({ mode: "default" });

test.beforeAll(async () => {
  test.setTimeout(60_000);
  await connectAccounts();
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)],
    {
      env: {
        ...process.env,
        ...serverEnv,
        APP_URL: BASE_URL,
        NODE_OPTIONS: `--import "${require.resolve("./fixtures/github-stub.mjs")}"`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout?.on("data", (chunk) => (output += chunk));
  server.stderr?.on("data", (chunk) => (output += chunk));

  // From this server's own output, not by asking the port: something else
  // answering there would not have the stub, and would call the real GitHub.
  await expect
    .poll(
      () => {
        if (stopped()) {
          throw new Error(`The server stopped before it was ready:\n${output}`);
        }
        return output.includes("[github-stub] loaded") && output.includes("Ready in");
      },
      { timeout: 45_000 },
    )
    .toBe(true);
});

test.afterAll(async () => {
  // Waits for the exit, so a retry finds the port free.
  if (server && !stopped()) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    const forced = setTimeout(() => server.kill("SIGKILL"), 5_000);
    await exited;
    clearTimeout(forced);
  }
  await disconnectAccounts();
});

type Identity = {
  id: number;
  emails: { email: string; verified: boolean; primary: boolean }[];
  emailsFail?: boolean;
};

const newGithubId = () => randomInt(1, 2 ** 47);
const verified = (email: string) => [{ email, verified: true, primary: true }];

// A visitor who has pressed "Continue with GitHub" and is about to come back.
async function visitor(playwright: PlaywrightWorkerArgs["playwright"]) {
  const request = await playwright.request.newContext({ baseURL: BASE_URL });
  const { csrfToken } = await (await request.get("/api/auth/csrf")).json();
  const started = await request.post("/api/auth/signin/github", {
    form: { csrfToken, callbackUrl: "/" },
    maxRedirects: 0,
  });
  const authorize = new URL(started.headers().location);
  expect(authorize.hostname).toBe("github.com");

  return {
    request,
    // GitHub sends the visitor back. Answers with where the app sends them.
    async comeBackAs(identity: Identity) {
      const callback = new URL(authorize.searchParams.get("redirect_uri")!);
      callback.searchParams.set(
        "code",
        Buffer.from(JSON.stringify(identity)).toString("base64url"),
      );
      const state = authorize.searchParams.get("state");
      if (state) {
        callback.searchParams.set("state", state);
      }
      const response = await request.get(callback.href, { maxRedirects: 0 });
      const { pathname, search } = new URL(response.headers().location, BASE_URL);
      return pathname + search;
    },
  };
}

async function signedInAs(request: APIRequestContext): Promise<string | undefined> {
  return (await (await request.get("/api/auth/session")).json())?.user?.id;
}

const securityEvents = (userId: string) =>
  output
    .split("\n")
    .filter((line) => line.startsWith('{"type":"security"'))
    .map((line) => JSON.parse(line))
    .filter((event) => event.userId === userId);

const linkedEmailSentTo = (email: string) =>
  output.includes(`[email:noop] GitHub was linked to your Jovra account -> ${email}`);

test("AC-5: a new visitor gets a verified account under their verified GitHub email", async ({
  playwright,
}) => {
  const email = uniqueEmail("gh-new");
  const id = newGithubId();
  const { request, comeBackAs } = await visitor(playwright);

  expect(await comeBackAs({ id, emails: verified(email) })).toBe("/");

  const [account] = await accountsByEmail(email);
  expect(account).toMatchObject({ githubId: String(id), emailVerifiedAt: expect.any(Date) });
  expect(await signedInAs(request)).toBe(account._id.toString());
});

for (const { name, emailsFail, error } of [
  { name: "an unverified GitHub email", emailsFail: false, error: "github_email_unverified" },
  { name: "a failed email lookup", emailsFail: true, error: "github_unavailable" },
]) {
  test(`AC-5: ${name} signs nobody in and leaves the matching account alone`, async ({
    playwright,
  }) => {
    const { id, email } = await createAccount("gh-victim");
    const before = await accountById(id);
    const { request, comeBackAs } = await visitor(playwright);

    const landed = await comeBackAs({
      id: newGithubId(),
      emails: [{ email, verified: false, primary: true }],
      emailsFail,
    });

    expect(landed).toBe(`/login?error=${error}`);
    expect(await signedInAs(request)).toBeUndefined();
    expect(await accountById(id)).toEqual(before);
    expect(output).toContain(
      `{"type":"security","event":"sign_in_failed","provider":"github","reason":"${error}"}`,
    );
  });
}

test("AC-6: a linked identity keeps its account when its GitHub email becomes someone else's", async ({
  playwright,
}) => {
  const githubId = newGithubId();
  const mine = await createAccount("gh-mine", { githubId: String(githubId) });
  const other = await createAccount("gh-other");
  const otherBefore = await accountById(other.id);
  const { request, comeBackAs } = await visitor(playwright);

  expect(await comeBackAs({ id: githubId, emails: verified(other.email) })).toBe("/");

  expect(await signedInAs(request)).toBe(mine.id);
  expect((await accountById(mine.id))?.email).toBe(mine.email);
  expect(await accountById(other.id)).toEqual(otherBefore);
});

test("AC-7, AC-16, AC-17: an account nobody verified goes to the GitHub user", async ({
  playwright,
}) => {
  const githubId = newGithubId();
  const { id, email } = await createAccount("gh-takeover", {
    emailVerifiedAt: null,
    passwordHash: "set-by-a-stranger",
    ...storedToken("loginLinkToken").fields,
    ...storedToken("passwordResetToken").fields,
  });
  const { request, comeBackAs } = await visitor(playwright);

  expect(await comeBackAs({ id: githubId, emails: verified(email) })).toBe("/");

  expect(await signedInAs(request)).toBe(id);
  expect(await accountById(id)).toMatchObject({
    githubId: String(githubId),
    passwordHash: null,
    loginLinkTokenHash: null,
    passwordResetTokenHash: null,
    emailVerifiedAt: expect.any(Date),
    sessionsValidFrom: expect.any(Date),
  });
  await expect.poll(() => linkedEmailSentTo(email)).toBe(true);
  await expect
    .poll(() => securityEvents(id))
    .toEqual([
      { type: "security", event: "email_verified", method: "github", userId: id },
      {
        type: "security",
        event: "github_linked",
        method: "github_verified_email",
        userId: id,
      },
      { type: "security", event: "sign_in", provider: "github", userId: id },
    ]);
});

test("AC-7: a verified account is not linked without proof", async ({ playwright }) => {
  const { id, email } = await createAccount("gh-verified");
  const { request, comeBackAs } = await visitor(playwright);

  expect(await comeBackAs({ id: newGithubId(), emails: verified(email) })).toBe(
    `/link-account?email=${encodeURIComponent(email)}`,
  );

  expect(await signedInAs(request)).toBeUndefined();
  expect(await accountById(id)).not.toHaveProperty("githubId");
});

// The bug these guard against needs the second request to read the account just
// as the first one writes it. So several rounds, each starting the second
// request a little later than the last. A pass never depends on the timing.
for (const { name, rounds, seed } of [
  {
    name: "new account",
    rounds: 40,
    seed: async () => uniqueEmail("gh-race-new"),
  },
  {
    name: "account nobody verified",
    rounds: 8,
    seed: async () => (await createAccount("gh-race-old", { emailVerifiedAt: null })).email,
  },
]) {
  test(`AC-6: two sign ins at once with one identity both get in (${name})`, async ({
    playwright,
  }) => {
    test.setTimeout(120_000);
    for (let round = 0; round < rounds; round++) {
      const email = await seed();
      const identity = { id: newGithubId(), emails: verified(email) };
      const visitors = await Promise.all([visitor(playwright), visitor(playwright)]);

      const landed = await Promise.all(
        visitors.map(async ({ comeBackAs }, index) => {
          await new Promise((resolve) => setTimeout(resolve, index * (round % 8)));
          return comeBackAs(identity);
        }),
      );

      expect(landed).toEqual(["/", "/"]);
      const accounts = await accountsByEmail(email);
      expect(accounts).toHaveLength(1);
      expect(accounts[0].pendingGithubId).toBeNull();
      const id = accounts[0]._id.toString();
      expect(await Promise.all(visitors.map(({ request }) => signedInAs(request)))).toEqual([
        id,
        id,
      ]);
      await Promise.all(visitors.map(({ request }) => request.dispose()));
    }
  });
}
