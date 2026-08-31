import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { processPhoto } from "@/lib/photo/process-photo";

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
