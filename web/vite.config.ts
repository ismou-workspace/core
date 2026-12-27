import { readFileSync } from 'node:fs';
import { ismouFavicon } from '@ismou-workspace/ui/vite';
import { phosphorIcons } from '@ismou-workspace/ui/vite/phosphor-icons';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** The version of Ismou, the core's: the release tag must match it (see the Release workflow). */
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

/** The core API in development; in production it serves this client itself. */
const CORE_API_URL = 'http://localhost:4000';

/**
 * Keeps the browser's `Host` (Vite's shorthand rewrites it to the API's): the authorization
 * server builds its endpoints' URLs from it, and they must be the public ones (this server), not
 * the API's own port, which serves no page.
 */
const toCoreApi = { target: CORE_API_URL, changeOrigin: false };

/** Serves the embed's own page where the built server does (`/embed` and under it). */
const embedPage: Plugin = {
  name: 'ismou-embed-page',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (/^\/embed(\/[^.?]*)?(\?|$)/.test(request.url ?? '')) request.url = '/embed.html';
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), ismouFavicon('core'), phosphorIcons(), embedPage],
  // Two pages: the core's, and Artemis's panel that apps frame.
  build: { rollupOptions: { input: ['index.html', 'embed.html'] } },
  define: { 'import.meta.env.ISMOU_VERSION': JSON.stringify(version) },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': toCoreApi,
      '/oidc': toCoreApi,
      '/interaction': toCoreApi,
      '/brand': toCoreApi,
      // The apps the core runs, from the marketplace, their WebSockets too.
      '/apps': { ...toCoreApi, ws: true },
    },
  },
});
