import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      externalizeDeps: {
        exclude: ['zod', 'jspdf'],
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: true,
    },
  },
  renderer: {
    build: {
      reportCompressedSize: false,
    },
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
    plugins: [tailwindcss(), react()],
  },
});
