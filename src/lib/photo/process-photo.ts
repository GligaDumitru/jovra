import "server-only";
import sharp from "sharp";

// Server-side half of upload: enforces the square crop can't be bypassed by
// a crafted request, caps resolution, and reencodes to one predictable
// format. Strips EXIF by default (no `.withMetadata()`) since a resume
// photo's EXIF can carry GPS coordinates nobody means to publish.
const PHOTO_DIMENSION = 480;
const JPEG_QUALITY = 85;

export async function processPhoto(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize(PHOTO_DIMENSION, PHOTO_DIMENSION, { fit: "cover", position: "attention" })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}
