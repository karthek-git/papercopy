import { t } from '@shared/i18n.js';
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error(t('err.readPhoto')));
    reader.readAsDataURL(blob);
  });
}

/** Shrinks a photo on the device (max edge maxPx, JPEG) so less data is uploaded. */
export async function resizeImage(file, maxPx = 2000, quality = 0.85) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error(t('err.processPhoto'));
  return { mediaType: 'image/jpeg', data: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
}
