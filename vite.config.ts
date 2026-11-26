import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react({ include: /\.(jsx|js|tsx|ts)$/ }), tailwindcss()],
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-i18next',
        'i18next',
        'lucide-react',
      ],
      alias: {
        '@': path.resolve(import.meta.dirname ?? '.', '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-i18next',
        'i18next',
        'i18next-browser-languagedetector',
        'lucide-react',
        'leaflet',
        'firebase/app',
        'firebase/analytics',
        'motion',
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) {
                return 'vendor-firebase';
              }
              if (id.includes('lucide-react')) {
                return 'vendor-lucide';
              }
              if (id.includes('i18next')) {
                return 'vendor-i18n';
              }
              if (id.includes('react') || id.includes('react-dom')) {
                return 'vendor-react';
              }
            }
            if (id.includes('/src/content/') && !id.includes('/src/content/stories/')) {
              if (id.endsWith('/ar.json')) return 'content-ar';
              if (id.endsWith('/en.json')) return 'content-en';
              if (id.endsWith('/id.json')) return 'content-id';
              if (id.endsWith('/th.json')) return 'content-th';
            }
            if (id.includes('/src/data/') && id.endsWith('.json')) {
              return 'data-json';
            }
          },
        },
      },
    },
  };
});
