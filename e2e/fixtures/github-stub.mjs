// Preloaded (node --import) into the app server that github-sign-in.spec.ts
// starts, so a GitHub sign-in can run end to end without GitHub. The app's own
// code is untouched: only what GitHub would have answered is made up.
//
// The sign-in code is the identity itself, as base64url JSON of
// { id, emails, emailsFail }, so the spec and this server share no state.
const realFetch = globalThis.fetch;

// The spec waits for this line.
console.info("[github-stub] loaded");

const json = (body, status = 200) => Response.json(body, { status });

globalThis.fetch = async function fetchWithoutGithub(input, init) {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input));

  if (url.hostname === "github.com") {
    const body = init?.body ? String(init.body) : await request.text();
    return json({
      access_token: new URLSearchParams(body).get("code"),
      token_type: "bearer",
      scope: "read:user,user:email",
    });
  }

  if (url.hostname === "api.github.com") {
    const headers = new Headers(init?.headers ?? request?.headers);
    const token = (headers.get("authorization") ?? "").replace("Bearer ", "");
    const identity = JSON.parse(Buffer.from(token, "base64url").toString());
    if (url.pathname === "/user") {
      return json({
        id: identity.id,
        login: "e2e",
        name: "E2E GitHub User",
        email: null,
        avatar_url: null,
      });
    }
    return identity.emailsFail ? json({ message: "down" }, 503) : json(identity.emails);
  }

  return realFetch(input, init);
};
