import "server-only";

export type SignInProvider = "credentials" | "login-link" | "onboarding-claim" | "github";

type SecurityEvent =
  | { event: "sign_in"; provider: SignInProvider; userId: string }
  | {
      event: "sign_in_failed";
      provider: SignInProvider;
      reason: "wrong_password" | "unusable_account" | "invalid_token";
      userId?: string;
    }
  | { event: "rate_limited"; bucket: string };

// One JSON line per security event, so a report can be investigated by
// searching the logs. The fields are a closed set on purpose: none of them
// can hold an email address, name, token, password or IP address, and the
// user id is the only thing that ties a line to a person.
export function logSecurityEvent(event: SecurityEvent): void {
  console.info(JSON.stringify({ type: "security", ...event }));
}
