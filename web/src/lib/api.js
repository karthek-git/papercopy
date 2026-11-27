export async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`Server not reachable (${res.status})`);
  return res.json();
}

export async function extract(images, { pageOffset } = {}) {
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(pageOffset === undefined ? { images } : { images, pageOffset }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}
