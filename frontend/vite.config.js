import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';

const catalog = new URL('./library-public/library/catalog.json', import.meta.url);
const studies = existsSync(catalog) ? JSON.parse(readFileSync(catalog, 'utf8')) : [];

export default defineConfig({
  base: './',
  publicDir: 'library-public',
  define: { __STUDIES__: JSON.stringify(studies) },
  build: { modulePreload: false },
  plugins: [
    react(),
    {
      name: 'keep-module-order',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          return html.replace(/<script (?![^>]*data-cfasync=)/g, '<script data-cfasync="false" ');
        },
      },
    },
    {
      name: 'offline-reader',
      apply: 'build',
      transformIndexHtml() {
        return [{
          tag: 'meta',
          injectTo: 'head-prepend',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: "default-src 'self'; connect-src 'self'; object-src 'none'; form-action 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'",
          },
        }];
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173 },
});
