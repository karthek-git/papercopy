const THUMB_WIDTH = 96;
const OUTPUT_MAX = 2000;
const OUTPUT_QUALITY = 0.85;

function describeCameraError(error) {
  if (error?.name === 'NotAllowedError') return 'Camera permission denied. Allow the camera for this site, or use the file picker.';
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'No camera available';
  return 'Could not start the camera';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the photo'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Opens the rear camera as a live video. grabFrame() gives a small greyscale picture for page
 * detection; capturePage() gives a full page photo in the same format as resizeImage().
 * Frames stay in memory; nothing is stored.
 */
export async function createCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(window.isSecureContext ? 'No camera available' : 'The camera needs HTTPS (or localhost)');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      audio: false,
    });
  } catch (error) {
    throw new Error(describeCameraError(error));
  }

  const video = document.createElement('video');
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  await video.play().catch(() => {});

  const thumb = document.createElement('canvas');
  const thumbContext = thumb.getContext('2d', { willReadFrequently: true });

  return {
    video,
    grabFrame() {
      const vw = video.videoWidth || THUMB_WIDTH;
      const vh = video.videoHeight || THUMB_WIDTH;
      thumb.width = THUMB_WIDTH;
      thumb.height = Math.max(1, Math.round((THUMB_WIDTH * vh) / vw));
      thumbContext.drawImage(video, 0, 0, thumb.width, thumb.height);
      const { data } = thumbContext.getImageData(0, 0, thumb.width, thumb.height);
      const grey = new Uint8Array(thumb.width * thumb.height);
      for (let i = 0; i < grey.length; i += 1) {
        grey[i] = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
      }
      return { grey, width: thumb.width, height: thumb.height };
    },
    async capturePage() {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) throw new Error('The camera is not ready yet');
      const scale = Math.min(1, OUTPUT_MAX / Math.max(vw, vh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', OUTPUT_QUALITY));
      if (!blob) throw new Error('Could not process the photo');
      return { mediaType: 'image/jpeg', data: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
    },
    stop() {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    },
  };
}
