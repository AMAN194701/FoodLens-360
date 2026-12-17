import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { validatePublicEnv } from './scripts/public-env.ts';
import { assetHeadersFile, browserSecurityHeaders, readAssetHeaders } from './scripts/security-headers.ts';

const workerOrigin = 'http://127.0.0.1:8787';
let builtHeaders: string;

export default defineConfig({
  plugins: [
    {
      name: 'foodlens-public-env',
      configResolved({ env }) {
        // Vite has already applied its internal NODE_ENV marker by this point.
        if (['development', 'production', 'test'].some((mode) => env.VITE_USER_NODE_ENV === mode)) delete env.VITE_USER_NODE_ENV;
        validatePublicEnv(env);
        builtHeaders = assetHeadersFile(browserSecurityHeaders(env));
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: '_headers', source: builtHeaders });
      },
      async configurePreviewServer({ config, middlewares }) {
        const headers = readAssetHeaders(await readFile(resolve(config.root, config.build.outDir, '_headers'), 'utf8'));
        middlewares.use((_request, response, next) => {
          for (const [key, value] of Object.entries(headers)) response.setHeader(key, value);
          next();
        });
      },
    },
    react(),
    tailwindcss(),
  ],
  preview: { host: 'localhost' },
  server: {
    host: 'localhost',
    proxy: {
      '^/api/(packaged-food|coach)(?:/|$)': {
        target: workerOrigin,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            // Wrangler resolves the API URL on its own port. Forward the origin
            // on that port only after matching it to the Vite page.
            if (request.headers.origin === `http://${request.headers.host}`
                || request.headers['sec-fetch-site'] === 'same-origin') {
              proxyRequest.setHeader('Origin', workerOrigin);
            }
          });
        },
      },
    },
  },
});
