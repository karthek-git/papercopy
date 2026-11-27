import { createApp } from './app.js';
import { getProvider } from './providers/index.js';

const port = Number(process.env.PORT) || 3000;
const provider = getProvider(process.env);
createApp({ provider }).listen(port, () => {
  console.log(`Paper-to-PC server on http://localhost:${port}`);
  console.log(`Extraction provider: ${provider.name}${provider.host ? ` (${provider.host})` : ''}`);
});
