import "server-only";
import sharp from "sharp";

// Server-side half of upload: enforces the square crop can't be bypassed by
// a crafted request, caps resolution, and reencodes to one predictable
// format. Strips EXIF by default (no `.withMetadata()`) since a resume
// photo's EXIF can carry GPS coordinates nobody means to publish.
const PHOTO_DIMENSION = 480;
const JPEG_QUALITY = 85;

// The formats this app actually accepts. Everything else is refused before
// any pixels are decoded.
//
// The upload action checks `file.type`, which is whatever the multipart
// part declared — attacker-controlled, so it is a convenience, not a gate.
// Without this check the only real gate was "whatever sharp will decode",
// and sharp decodes a great deal more: TIFF, GIF, AVIF, HEIF, SVG, PDF.
// Declaring `image/png` and sending an SVG routed untrusted input into
// librsvg and libxml2, and the others into their own libvips decoders — a
// materially larger parser surface than three raster formats, reachable by
// an unauthenticated caller. Not stored XSS (the output is unconditionally
// re-encoded to JPEG, so no SVG is ever persisted or served) and not the
// classic SVG local-file read (librsvg refuses external resources for
// in-memory input): what it is, is memory-safety bugs in decoders this app
// never meant to expose.
const ALLOWED_FORMATS: readonly string[] = ["jpeg", "png", "webp"];

// 50 megapixels is far above any real photograph and far below sharp's own
// ~268MP default, which is the ceiling on how much memory one upload can
// ask libvips for. Stated explicitly so the bound is a decision.
const MAX_INPUT_PIXELS = 50_000_000;

// Distinguishable from a decode failure so the action can tell the caller
// which of the two happened.
export class UnsupportedPhotoFormatError extends Error {
  constructor(format: string) {
    super(`Unsupported photo format: ${format}`);
    this.name = "UnsupportedPhotoFormatError";
  }
}

const SHARP_OPTIONS = { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS } as const;

export async function processPhoto(input: Buffer): Promise<Buffer> {
  // Reads the container header only — no full decode — so an unsupported
  // format costs nothing beyond the header parse.
  const { format } = await sharp(input, SHARP_OPTIONS).metadata();
  if (!format || !ALLOWED_FORMATS.includes(format)) {
    throw new UnsupportedPhotoFormatError(format ?? "unknown");
  }

  return sharp(input, SHARP_OPTIONS)
    .rotate()
    .resize(PHOTO_DIMENSION, PHOTO_DIMENSION, { fit: "cover", position: "attention" })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}
