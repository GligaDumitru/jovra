import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { processPhoto, UnsupportedPhotoFormatError } from "@/lib/photo/process-photo";

async function makePngBuffer(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 50, b: 50 } },
  })
    .png()
    .toBuffer();
}

describe("processPhoto", () => {
  it("outputs a square JPEG at the fixed dimension regardless of input shape", async () => {
    const input = await makePngBuffer(800, 400); // wide, non-square input
    const output = await processPhoto(input);
    const meta = await sharp(output).metadata();

    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(480);
  });

  it("upsizes a smaller input to the fixed dimension", async () => {
    const input = await makePngBuffer(100, 100);
    const output = await processPhoto(input);
    const meta = await sharp(output).metadata();

    expect(meta.width).toBe(480);
    expect(meta.height).toBe(480);
  });

  it("strips EXIF/metadata from the output", async () => {
    const input = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .withExif({ IFD0: { Make: "TestCam" } })
      .jpeg()
      .toBuffer();

    const output = await processPhoto(input);
    const meta = await sharp(output).metadata();

    expect(meta.exif).toBeUndefined();
  });
});

// `file.type` in the upload action is whatever the multipart part declared,
// so the container check here is the only real format gate. Without it the
// gate was "whatever sharp will decode", which is a much larger set of
// decoders than the three formats this app accepts.
describe("processPhoto format verification", () => {
  it("accepts each format the app claims to support", async () => {
    const square = {
      create: { width: 300, height: 300, channels: 3 as const, background: { r: 1, g: 2, b: 3 } },
    };
    for (const input of [
      await sharp(square).jpeg().toBuffer(),
      await sharp(square).png().toBuffer(),
      await sharp(square).webp().toBuffer(),
    ]) {
      const meta = await sharp(await processPhoto(input)).metadata();
      expect(meta.format).toBe("jpeg");
    }
  });

  it("refuses an SVG, the widest parser surface sharp would otherwise open", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300"/></svg>',
    );

    await expect(processPhoto(svg)).rejects.toThrow(UnsupportedPhotoFormatError);
  });

  it("refuses formats sharp decodes but the app never accepts", async () => {
    const square = {
      create: { width: 120, height: 120, channels: 3 as const, background: { r: 9, g: 9, b: 9 } },
    };

    await expect(processPhoto(await sharp(square).tiff().toBuffer())).rejects.toThrow(
      UnsupportedPhotoFormatError,
    );
    await expect(processPhoto(await sharp(square).gif().toBuffer())).rejects.toThrow(
      UnsupportedPhotoFormatError,
    );
  });

  // A decode failure and a wrong-but-valid format are different answers
  // for the caller: one is worth retrying, the other never will be.
  it("does not report unrecognisable bytes as an unsupported format", async () => {
    await expect(processPhoto(Buffer.from("not an image at all"))).rejects.not.toThrow(
      UnsupportedPhotoFormatError,
    );
  });
});
