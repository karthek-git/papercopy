import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const keyPath = path.join(here, 'certs/key.pem');
const certPath = path.join(here, 'certs/cert.pem');
const https = existsSync(keyPath) && existsSync(certPath)
  ? { key: readFileSync(keyPath), cert: readFileSync(certPath) }
  : undefined;
const target = 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  root: 'web',
  resolve: { alias: { '@shared': path.join(here, 'shared') } },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        phone: path.join(here, 'web/phone.html'),
        pc: path.join(here, 'web/pc.html'),
      },
    },
  },
  server: {
    host: true,
    https,
    fs: { allow: ['..'] },
    proxy: {
      '/api': target,
      '/mock-fhir': target,
      '/relay': { target, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{js,jsx}'],
  },
});
