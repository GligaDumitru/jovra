import "server-only";

import type { StoredHtmlLoader } from "@/lib/sanitize-html";

export type SignInProvider = "credentials" | "login-link" | "onboarding-claim" | "github";

type SecurityEvent =
  | { event: "sign_in"; provider: SignInProvider; userId: string }
  | {
      event: "sign_in_failed";
      provider: SignInProvider;
      reason:
        | "wrong_password"
        | "unusable_account"
        | "invalid_token"
        | "github_email_unverified"
        | "github_unavailable";
      userId?: string;
    }
  | { event: "rate_limited"; bucket: string }
  | { event: "password_reset"; userId: string }
  | {
      event: "email_verified";
      method: "verification_link" | "login_link" | "password_reset" | "github";
      userId: string;
    }
  | {
      event: "github_linked";
      method: "password" | "magic_link" | "github_verified_email";
      userId: string;
    }
  | { event: "session_ended"; reason: "revoked" | "expired" | "user_missing"; userId?: string }
  // `error` is the error's name, never its message, which can quote values.
  | { event: "session_check_unavailable"; error: string; userId?: string }
  // `paths` are field paths like `employment.2.description`, never content.
  | {
      event: "stored_html_changed";
      resumeId: string;
      loader: StoredHtmlLoader;
      paths: string[];
      pathCount: number;
    }
  // A file whose bytes do not match what it claims to be, or a DOCX that
  // fails the zip checks. Never a file name, content or extracted text.
  // Spec 0005, AC-14.
  | ((
      | { kind: "photo" | "pdf"; reason: "signature" }
      | { kind: "docx"; reason: DocxRejectReason | "signature" | "text_length" }
    ) & {
      event: "upload_rejected";
      action: "uploadPhotoAction" | "importResumeAction" | "uploadCvAction";
    })
  // The import clamp changed the model's output beyond trimming. `paths`
  // are field paths (the first 20), never values.
  | { event: "import_clamped"; resumeId: string; paths: string[]; pathCount: number }
  // Export refusals and failures (spec 0006, AC-8). Never a resume id,
  // content or URL path. `anon` is left out for `cross_site`: that check
  // runs before the session is read.
  | {
      event: "export_refused";
      reason: "cross_site" | "rate_limited" | "already_running" | "busy";
      format: ExportLogFormat;
      anon?: boolean;
    }
  // `error` is the error's name only, never its message.
  | { event: "export_failed"; reason: "timeout"; format: ExportLogFormat }
  | { event: "export_failed"; reason: "error"; format: ExportLogFormat; error: string }
  // A subresource the print page asked for and the render refused.
  // `origin` is the scheme and host only, never a path or query.
  | { event: "export_request_blocked"; origin: string }
  // A preview export with no automation bypass secret, refused before
  // Chromium launches (spec 0008, AC-6). Never the secret or a URL.
  | { event: "render_bypass_missing"; format: ExportLogFormat }
  // callerIp() found neither x-real-ip nor x-forwarded-for on Vercel,
  // which sets both (spec 0008, AC-3). Never an address.
  | { event: "ip_missing" }
  // AI refusals and failures (spec 0007, AC-11). Never a prompt, model
  // output, resume text, file name or email address. `error` is the
  // error's name only (or EmptyOutput / OutputTooLong), and `status` the
  // provider's numeric status code.
  | { event: "ai_refused"; reason: "sign_in"; feature: AiFeature }
  | { event: "ai_refused"; reason: "rate_limited"; feature: AiFeature; scope: "account" | "ip" }
  | {
      event: "ai_failed";
      reason: "timeout" | "error";
      feature: AiFeature;
      error: string;
      status?: number;
    };

export type AiFeature =
  "rewrite" | "critique" | "keyword_gap" | "cover_letter" | "import" | "upload_cv";

export type ExportLogFormat = "pdf" | "cover_letter_pdf" | "docx";

export type DocxRejectReason =
  | "zip_structure"
  | "zip_entries"
  | "zip_size"
  | "zip_method"
  | "zip_encrypted"
  | "zip_missing_document";

// One JSON line per security event, so a report can be investigated by
// searching the logs. The fields are a closed set on purpose: none of them
// can hold an email address, name, token, password or IP address, and the
// user id is the only thing that ties a line to a person.
export function logSecurityEvent(event: SecurityEvent): void {
  console.info(JSON.stringify({ type: "security", ...event }));
}
