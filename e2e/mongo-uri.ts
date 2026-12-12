// Derives a dedicated E2E database URI from the app's own MONGODB_URI by
// swapping only the database name in the path — same cluster, same
// credentials, zero new secrets to provision. This keeps E2E runs (which
// register real users and create real resumes) completely isolated from
// jovra_preprod, the database local dev and production actually share.
export function deriveE2eMongoUri(baseUri: string, testDbName = "jovra_e2e") {
  const url = new URL(baseUri);
  url.pathname = `/${testDbName}`;
  return url.toString();
}

// Last line of defense for tooling that replaces documents: checks the URI
// that will really be used, after every override and derivation. The message
// never includes the URI, since it carries credentials.
export function assertE2eMongoUri(uri: string, expectedDbName = "jovra_e2e") {
  let dbName: string;
  try {
    dbName = decodeURIComponent(new URL(uri).pathname.slice(1));
  } catch {
    throw new Error("The e2e MongoDB URI could not be parsed. Nothing was connected.");
  }
  if (dbName !== expectedDbName) {
    throw new Error(
      `Refusing to run against database "${dbName || "(none)"}": only "${expectedDbName}" is allowed. Nothing was connected.`,
    );
  }
}
