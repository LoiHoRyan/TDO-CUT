import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('@huggingface/transformers') || id.includes('onnxruntime')) {
              return 'vendor-ai';
            }
            if (id.includes('mp4box') || id.includes('mp4-muxer')) {
              return 'vendor-media';
            }
            if (id.includes('better-auth') || id.includes('@better-fetch') || id.includes('jose') || id.includes('zod')) {
              return 'vendor-auth';
            }
            if (id.includes('lucide-react') || id.includes('motion')) {
              return 'vendor-ui';
            }
            if (id.includes('react-dom') || id.includes(`${path.sep}react${path.sep}`) || id.includes('/react/')) {
              return 'vendor-react';
            }
          },
        },
      },
    },
  };
});
