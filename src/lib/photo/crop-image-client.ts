// Client-only canvas cropping (standard react-easy-crop recipe) — sharp
// re-squares/reencodes server-side regardless, so this step's real job is
// letting the user control which part of the photo gets kept, not final
// output quality.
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
