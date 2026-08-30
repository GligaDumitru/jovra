import "server-only";
import sharp from "sharp";

// Epic 10 — the server-side half of upload: the client already cropped to
// a square via react-easy-crop before this ever runs, so this isn't doing
// the actual cropping decision, just enforcing it can't be bypassed by a
// crafted request (resize with fit: "cover" re-squares anything that
// somehow isn't), capping print/PDF-reasonable resolution, and reencoding
// to a single predictable format. `sharp` strips EXIF/metadata by default
// (no `.withMetadata()` call) — deliberate, not an oversight: a resume
// photo's EXIF can carry GPS coordinates and device info nobody uploading
// a profile photo means to publish.
const PHOTO_DIMENSION = 480;
const JPEG_QUALITY = 85;

export async function processPhoto(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize(PHOTO_DIMENSION, PHOTO_DIMENSION, { fit: "cover", position: "attention" })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}
