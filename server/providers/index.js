import { createAzureProvider } from './azure.js';
import { createOpenAiCompatibleProvider } from './openaiCompatible.js';
import { createDemoProvider } from './demo.js';

/** One provider per deployment, chosen by EXTRACT_PROVIDER. There is no automatic fallback. */
export function getProvider(env = process.env, deps = {}) {
  const name = env.EXTRACT_PROVIDER || (env.AZURE_OPENAI_API_KEY ? 'azure' : 'demo');
  switch (name) {
    case 'azure': return createAzureProvider(env, deps);
    case 'openai-compatible': return createOpenAiCompatibleProvider(env, deps);
    case 'demo': return createDemoProvider();
    default: throw new Error(`Unknown EXTRACT_PROVIDER "${name}" (use azure, openai-compatible or demo)`);
  }
}
