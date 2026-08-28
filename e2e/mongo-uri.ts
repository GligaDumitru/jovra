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
