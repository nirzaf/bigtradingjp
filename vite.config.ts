import { defineConfig } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'cloudflare'
    ? [cloudflare({ viteEnvironment: { name: 'ssr' } }), tanstackStart(), react()]
    : [tanstackStart(), nitro({ compressPublicAssets: { brotli: true, gzip: true } }), react()],
  server: { port: 5173 },
  optimizeDeps: { include: ['lucide-react'] },
}));
