import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';
import { copyFileSync, mkdirSync, existsSync } from 'fs';
import { build } from 'vite';

// Custom plugin to copy pdf.worker into dist after build
function copyPdfWorker() {
  return {
    name: 'copy-pdf-worker',
    closeBundle() {
      const workerSrc = resolve(__dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
      const distDir = resolve(__dirname, 'dist');
      const workerDest = resolve(distDir, 'pdf.worker.min.mjs');

      if (!existsSync(distDir)) {
        mkdirSync(distDir, { recursive: true });
      }

      try {
        copyFileSync(workerSrc, workerDest);
        console.log('✓ Copied pdf.worker.min.mjs to dist/');
      } catch (err) {
        console.warn('⚠ Failed to copy PDF worker:', err);
      }
    },
  };
}

/**
 * Custom plugin that builds content scripts as IIFE (self-contained, no imports)
 * after the main ESM build completes. Content scripts in Chrome extensions
 * are loaded as classic scripts, so they cannot use ES module import/export syntax.
 */
function buildContentScripts() {
  return {
    name: 'build-content-scripts',
    async closeBundle() {
      console.log('Building content scripts as IIFE...');

      const contentScriptEntries = {
        'linkedin-discovery': resolve(__dirname, 'src/content-scripts/linkedin/discovery.ts'),
        'linkedin-apply': resolve(__dirname, 'src/content-scripts/linkedin/apply.ts'),
        'indeed-discovery': resolve(__dirname, 'src/content-scripts/indeed/discovery.ts'),
        'indeed-apply': resolve(__dirname, 'src/content-scripts/indeed/apply.ts'),
      };

      for (const [name, entry] of Object.entries(contentScriptEntries)) {
        await build({
          configFile: false,
          resolve: {
            alias: {
              '@': resolve(__dirname, 'src'),
            },
          },
          build: {
            outDir: 'dist',
            emptyOutDir: false, // Don't wipe the main build output
            rollupOptions: {
              input: { [name]: entry },
              output: {
                format: 'iife',
                entryFileNames: '[name].js',
                // No chunk splitting — everything inlined
                inlineDynamicImports: true,
              },
            },
            target: 'esnext',
            minify: false,
            sourcemap: true,
            // Don't copy public dir again
            copyPublicDir: false,
          },
          // No plugins needed for content scripts (no React, no Tailwind)
          plugins: [],
        });
        console.log(`  ✓ Built ${name}.js (IIFE, self-contained)`);
      }

      console.log('✓ All content scripts built as IIFE');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), copyPdfWorker(), buildContentScripts()],
  base: './',
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup.html'),
        sidepanel: resolve(__dirname, 'sidepanel.html'),
        'service-worker': resolve(__dirname, 'src/background/serviceWorker.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
    target: 'esnext',
    minify: false,
    sourcemap: true,
  },
  publicDir: 'public',
});
