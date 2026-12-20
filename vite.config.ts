import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(import.meta.dirname ?? '.', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const APP_VERSION = readPackageVersion();
const BUILD_STAMP = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const APP_BUILD_ID = process.env.VITE_APP_BUILD_ID || `${APP_VERSION}+${BUILD_STAMP}`;

export default defineConfig(() => {
  return {
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
      __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID),
    },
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
      alias: [
        {
          find: '@',
          replacement: path.resolve(import.meta.dirname ?? '.', '.'),
        },
        {
          find: /^react$/,
          replacement: path.resolve(import.meta.dirname ?? '.', 'node_modules/react'),
        },
        {
          find: /^react\/jsx-runtime$/,
          replacement: path.resolve(import.meta.dirname ?? '.', 'node_modules/react/jsx-runtime.js'),
        },
        {
          find: /^react\/jsx-dev-runtime$/,
          replacement: path.resolve(import.meta.dirname ?? '.', 'node_modules/react/jsx-dev-runtime.js'),
        },
        {
          find: /^react-dom\/client$/,
          replacement: path.resolve(import.meta.dirname ?? '.', 'node_modules/react-dom/client.js'),
        },
        {
          find: /^react-dom$/,
          replacement: path.resolve(import.meta.dirname ?? '.', 'node_modules/react-dom'),
        },
      ],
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
        'd3-geo',
        'd3-delaunay',
        'topojson-client',
        'jszip',
        '@firebase/app',
        '@firebase/analytics',
        '@firebase/auth',
        '@firebase/firestore',
        '@firebase/storage',
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? (false as const) : undefined,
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
              if (
                id.includes('/node_modules/react/') ||
                id.includes('/node_modules/react-dom/') ||
                id.includes('/node_modules/scheduler/')
              ) {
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
