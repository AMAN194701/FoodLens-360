import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { validatePublicEnv } from './scripts/public-env.ts';

const workerOrigin = 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [
    {
      name: 'foodlens-public-env',
      configResolved({ env }) {
        // Vite has already applied its internal NODE_ENV marker by this point.
        if (['development', 'production', 'test'].some((mode) => env.VITE_USER_NODE_ENV === mode)) delete env.VITE_USER_NODE_ENV;
        validatePublicEnv(env);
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
