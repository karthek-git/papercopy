import http from 'node:http';
import https from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { attachRelay } from './relay.js';
import { getProvider } from './providers/index.js';

const port = Number(process.env.PORT) || 3000;
const provider = getProvider(process.env);
const app = createApp({ provider });

const secure = existsSync('certs/key.pem') && existsSync('certs/cert.pem');
const server = secure
  ? https.createServer({ key: readFileSync('certs/key.pem'), cert: readFileSync('certs/cert.pem') }, app)
  : http.createServer(app);
attachRelay(server);
server.listen(port, () => {
  console.log(`Paper-to-PC server on ${secure ? 'https' : 'http'}://localhost:${port}`);
  console.log(`Extraction provider: ${provider.name}${provider.host ? ` (${provider.host})` : ''}`);
  if (!secure) console.log('No certs/ found: run scripts/gen-cert.sh for HTTPS (needed for the camera on a real iPhone).');
});
