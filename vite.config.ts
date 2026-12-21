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
            const norm = id.replace(/\\/g, '/');
            if (norm.includes('/src/utils/whisperAutoCaptions')) {
              return 'engine-captions';
            }
            if (norm.includes('/src/utils/projectDatabase') || norm.includes('/src/utils/storageSafety')) {
              return 'engine-storage';
            }
            if (norm.includes('/src/components/HomeLauncherAndModals')) {
              return 'ui-home';
            }
            if (norm.includes('/src/components/AuthViews')) {
              return 'ui-auth';
            }
            if (norm.includes('/src/components/VideoPreviewCanvas') || norm.includes('/src/components/MultiTrackTimeline')) {
              return 'ui-workstation';
            }
            if (!norm.includes('node_modules')) return;
            if (norm.includes('@huggingface/transformers') || norm.includes('onnxruntime')) {
              return 'vendor-ai';
            }
            if (norm.includes('mp4box') || norm.includes('mp4-muxer')) {
              return 'vendor-media';
            }
            if (norm.includes('better-auth') || norm.includes('@better-fetch') || norm.includes('jose') || norm.includes('zod')) {
              return 'vendor-auth';
            }
            if (norm.includes('node_modules/three') || norm.includes('/node_modules/three/')) {
              return 'vendor-three';
            }
            if (norm.includes('lucide-react') || norm.includes('motion')) {
              return 'vendor-ui';
            }
            if (norm.includes('react-dom') || norm.includes('/react/')) {
              return 'vendor-react';
            }
          },
        },
      },
    },
  };
});
