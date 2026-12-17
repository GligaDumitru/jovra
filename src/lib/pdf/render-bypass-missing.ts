// Thrown by renderPdf on a preview with no automation bypass secret, before
// Chromium launches (spec 0008, AC-6). Without the secret Chromium would
// get the SSO login page, and the export would fail only at the selector
// wait or the render deadline. runExport maps it like any render error:
// `export_failed`, reason `error`, a 500. Kept in its own file, like
// RenderTimeoutError, so it can be named without loading the renderer.
export class RenderBypassMissingError extends Error {
  constructor() {
    super("A preview export needs VERCEL_AUTOMATION_BYPASS_SECRET");
    this.name = "RenderBypassMissingError";
  }
}
