// Client-only canvas cropping — the standard react-easy-crop recipe
// (draw the source image onto a canvas sized to the crop rectangle, read
// it back out as a Blob). This is what turns the user's on-screen crop
// selection into the actual square image bytes uploadPhotoAction receives
// — sharp (server-side) then re-squares/reencodes/caps it regardless, so
// this step's real job is giving the user control over *which* part of
// their photo gets kept, not producing final output quality.
export type CroppedAreaPixels = { x: number; y: number; width: number; height: number };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("Couldn't load that image.")));
    image.src = src;
  });
}

export async function getCroppedImageBlob(
  imageSrc: string,
  crop: CroppedAreaPixels,
): Promise<Blob> {
  const image = await loadImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = crop.width;
  canvas.height = crop.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas isn't supported in this browser.");
  }
  ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Couldn't process that image."));
        }
      },
      "image/jpeg",
      0.92,
    );
  });
}
