import { downscaleSize } from "./downscaleSize";

/**
 * A photo as a JPEG small enough to send (longest side 1200 px, quality 0.8), turned upright
 * from its EXIF orientation: a phone photo is stored sideways with a tag saying so.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = downscaleSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("couldn't encode"))), "image/jpeg", 0.8),
    );
  } finally {
    bitmap.close();
  }
}
