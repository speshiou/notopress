import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [tailwindcss()],
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: 'hono/jsx',
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    cssCodeSplit: true,
    rollupOptions: {
      preserveEntrySignatures: 'exports-only',
      input: {
        app: path.resolve(rootDir, 'src/styles/app.css'),
        'widgets/runtime': path.resolve(rootDir, 'src/widgets/runtime.ts'),
        'widgets/tradingview': path.resolve(rootDir, 'src/widgets/tradingview.ts'),
        'widgets/video-preview': path.resolve(rootDir, 'src/widgets/video-preview.ts'),
      },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          const names = assetInfo.names ?? [];
          if (names.some((name) => name.endsWith('.css'))) {
            return 'assets/app.css';
          }
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
});
