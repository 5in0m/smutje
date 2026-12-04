// Photos shrunk in the browser: for the import at most 2048 px on the long side, pantry photos 1024 px; re-encoded as JPEG (ADR-030, ADR-031, ADR-038).

export const MAX_PHOTO_SIDE = 2048;
export const PHOTO_QUALITY = 0.85;

/** Keeps the aspect ratio; smaller photos stay as they are. */
export function photoTargetSize(
  width: number,
  height: number,
  maxSide: number = MAX_PHOTO_SIDE,
): { width: number; height: number } {
  const longSide = Math.max(width, height);
  if (longSide <= maxSide) return { width, height };
  const scale = maxSide / longSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Base64 of the bytes, without the `data:` prefix. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => {
      reject(new Error('read failed'));
    };
    reader.readAsDataURL(blob);
  });
}

/** Turns as in EXIF, shrinks and re-encodes as JPEG; `undefined` if the browser cannot read the image. */
export async function shrinkPhoto(
  file: Blob,
  maxSide: number = MAX_PHOTO_SIDE,
  quality: number = PHOTO_QUALITY,
): Promise<{ mime: 'image/jpeg'; base64: string } | undefined> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = photoTargetSize(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (context === null) return undefined;
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', quality);
    });
    return blob === null ? undefined : { mime: 'image/jpeg', base64: await toBase64(blob) };
  } catch {
    return undefined;
  }
}
