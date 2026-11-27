import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getProvider } from './providers/index.js';
import { extractDocuments } from './extract.js';
import { httpError } from './errors.js';
import { createMockFhir } from './mockFhir.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGES = 20;

function checkImages(images) {
  if (!Array.isArray(images) || images.length === 0) throw httpError(400, 'Send at least one image');
  if (images.length > MAX_IMAGES) throw httpError(400, `Send at most ${MAX_IMAGES} images`);
  for (const img of images) {
    if (!img || !MEDIA_TYPES.has(img.mediaType) || typeof img.data !== 'string' || img.data === '') {
      throw httpError(400, 'Each image needs a mediaType of image/jpeg, image/png or image/webp and base64 data');
    }
  }
}

export function createApp({ provider = getProvider(process.env), publicUrl = process.env.PUBLIC_URL ?? null } = {}) {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, demo: provider.name === 'demo', provider: provider.name });
  });

  app.get('/api/config', (_req, res) => res.json({ publicUrl }));

  app.post('/api/extract', async (req, res) => {
    try {
      checkImages(req.body?.images);
      const pageOffset = req.body.pageOffset === undefined ? 0 : req.body.pageOffset;
      if (!Number.isInteger(pageOffset) || pageOffset < 0 || pageOffset > 1000) throw httpError(400, 'pageOffset must be a whole number from 0 to 1000');
      res.json(await extractDocuments(req.body.images, provider, { pageOffset }));
    } catch (err) {
      const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
      res.status(status).json({ error: status === 500 ? 'Extraction failed' : err.message });
    }
  });

  app.use('/mock-fhir', createMockFhir().router);

  const dist = path.join(root, 'dist');
  if (existsSync(dist)) app.use(express.static(dist));

  return app;
}
