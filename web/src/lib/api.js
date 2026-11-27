import { t } from '@shared/i18n.js';
export async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(t('err.serverDown', { status: res.status }));
  return res.json();
}

export async function extract(images, { pageOffset } = {}) {
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(pageOffset === undefined ? { images } : { images, pageOffset }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || t('err.requestFailed', { status: res.status }));
  return body;
}
