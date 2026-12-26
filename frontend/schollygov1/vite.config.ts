import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
import { createSessionProxy } from './session/proxy.mjs';

function attachProxy(server: ViteDevServer | PreviewServer) {
  const proxy = createSessionProxy({
    database: ':memory:',
    apiOrigin: 'http://127.0.0.1:8000',
    origin: req => {
      const host = req.headers.host;
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return null;
      return (req.socket.encrypted ? 'https://' : 'http://') + host;
    }
  });
  server.middlewares.use((req, res, next) => {
    if (/^\/api(?:\/|\?|$)/i.test(req.url ?? '')) void proxy.handler(req, res);
    else next();
  });
  server.httpServer?.once('close', proxy.close);
}

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      { name: 'student-session', configureServer: attachProxy, configurePreviewServer: attachProxy },
      react(),
      tailwindcss(),
      ...(process.env.TEST_MODE === 'true' ? [] : [
        VitePWA({
          registerType: 'prompt',
          injectRegister: 'script',
          workbox: {
            skipWaiting: false,
            clientsClaim: true,
            cleanupOutdatedCaches: true,
            globPatterns: ['index.html', 'registerSW.js', 'assets/**/*.{js,css,woff2}'],
            navigateFallbackDenylist: [/^\/api(?:\/|\?|$)/i],
            // Never persist API results or enqueue failed mutations for background sync.
            runtimeCaching: (['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] as const).map(method => ({
              method,
              urlPattern: ({ url }) => /^\/api(?:\/|$)/i.test(url.pathname),
              handler: 'NetworkOnly' as const,
              options: { fetchOptions: { cache: 'no-store' as const } },
            })),
          },
          includeAssets: ['favicon.svg', 'logo-192.png', 'logo-512.png'],
          manifest: {
            name: 'SchollyGo',
            short_name: 'SchollyGo',
            description: 'A platform for students and partners',
            theme_color: '#ffffff',
            background_color: '#ffffff',
            display: 'standalone',
            start_url: '/',
            scope: '/',
            icons: [
              {
                src: '/logo-192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any maskable'
              },
              {
                src: '/logo-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any maskable'
              }
            ]
          },
          devOptions: {
            enabled: true,
            type: 'module',
            navigateFallback: 'index.html',
          }
        })
      ])
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    build: {
      // Keep small font subsets under font-src 'self' and in the worker precache.
      assetsInlineLimit: file => file.endsWith('.woff2') ? false : undefined,
      rollupOptions: {
        // Let Vite handle chunking automatically to prevent circular dependency errors
      }
    },
    server: {
      strictPort: true, // Fail if port is in use, preventing silent CORS issues
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {
        ignored: ['**/test-results/**', '**/playwright-report/**', '**/.playwright/**', '**/dev-dist/**']
      },
    },
  };
});
