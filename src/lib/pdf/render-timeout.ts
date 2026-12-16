// Thrown when a PDF render passes its deadline, or when any puppeteer step
// inside it times out. The export routes answer it with 504 (spec 0006,
// AC-5). Kept in its own file so the guard can recognize it without
// loading the renderer.
export class RenderTimeoutError extends Error {
  constructor() {
    super("The PDF render passed its deadline");
    this.name = "RenderTimeoutError";
  }
}
