import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function wellKnownPlugin(): Plugin {
  const assetlinksPath = path.resolve(process.cwd(), 'public/.well-known/assetlinks.json');

  const handler = (req: any, res: any, next: any) => {
    const rawUrl = req.url?.split('?')[0];
    if (rawUrl === '/.well-known/assetlinks.json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      if (fs.existsSync(assetlinksPath)) {
        res.writeHead(200);
        fs.createReadStream(assetlinksPath).pipe(res);
        return;
      }

      const fallbackJson = JSON.stringify([
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: "studio.ai.digital_emerge_salary.twa",
            sha256_cert_fingerprints: [
              "5F:F9:7D:FC:22:C4:90:E2:18:EB:A2:76:DE:AD:0B:A9:77:0D:80:A2:B7:94:A6:49:49:BD:8B:D4:83:FF:29:0C"
            ]
          }
        }
      ], null, 2);
      res.writeHead(200);
      res.end(fallbackJson);
      return;
    }
    next();
  };

  return {
    name: 'serve-well-known',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      wellKnownPlugin(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'manifest.json', 'manifest.webmanifest', 'icons/*.png', '.well-known/assetlinks.json'],
        manifestFilename: 'manifest.webmanifest',
        manifest: {
          id: 'digital-emerge-salary',
          name: 'Digital Emerge Salary',
          short_name: 'Digital Emerge Salary',
          description: 'Automatic employee salary, attendance, late deductions, advances, and payroll management system for business owners.',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest,json}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/__/, /^\/api/, /^\/\.well-known/],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.', '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
