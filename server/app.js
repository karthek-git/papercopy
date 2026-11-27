import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    const demo = !process.env.AZURE_OPENAI_API_KEY && !process.env.EXTRACT_PROVIDER;
    res.json({ ok: true, demo });
  });

  const dist = path.join(root, 'dist');
  if (existsSync(dist)) app.use(express.static(dist));

  return app;
}
