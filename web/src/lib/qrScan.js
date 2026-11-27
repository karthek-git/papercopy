import jsQR from 'jsqr';

/** Reads one QR code from RGBA pixels. Returns its text, or null when there is none. */
export function decodeQr(data, width, height) {
  const result = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
  return result ? result.data : null;
}

function describeCameraError(error) {
  if (error?.name === 'NotAllowedError') return 'Camera permission denied. Allow the camera for this site, or paste the link instead.';
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'No camera available. Paste the link instead.';
  return 'Could not start the camera. Paste the link instead.';
}

/**
 * Opens the rear camera inside `container` and calls onText(text) whenever a QR code is read
 * (about 5 times a second while one is in view). Returns {stop}. Frames stay in memory.
 */
export async function startQrScanner({ container, onText }) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(window.isSecureContext ? 'No camera available. Paste the link instead.' : 'The camera needs HTTPS (or localhost). Paste the link instead.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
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
  container.appendChild(video);
  await video.play().catch(() => {});

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const timer = setInterval(() => {
    if (!video.videoWidth) return;
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const text = decodeQr(data, canvas.width, canvas.height);
    if (text) onText(text);
  }, 200);

  return {
    stop() {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      video.remove();
    },
  };
}
