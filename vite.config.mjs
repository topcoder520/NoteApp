import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

// SQL.js powers the browser test adapter. WebAssembly compilation needs
// 'wasm-unsafe-eval'; this does not enable eval() for JavaScript.
const BASE_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'";

function contentSecurityPolicyPlugin() {
  return {
    name: 'noteapp-content-security-policy',
    transformIndexHtml(html, context) {
      // Vite's HMR client needs loopback WebSockets during development.
      const connectSource = context.server
        ? "'self' https: ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:*"
        : "'self'";
      return html.replace(
        '__NOTEAPP_CSP__',
        `${BASE_CSP}; connect-src ${connectSource}`,
      );
    },
  };
}

function stripRemoteVantFontFallback() {
  return {
    name: 'noteapp-strip-remote-vant-font',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]vant[\\/](?:lib|es)[\\/]index\.css(?:\?.*)?$/.test(id)) return null;
      const cleaned = code.replace(
        /,\s*url\((?:https?:)?\/\/at\.alicdn\.com\/[^)]*\)\s*format\(["']woff["']\)/g,
        '',
      );
      return cleaned === code ? null : { code: cleaned, map: null };
    },
  };
}

export default defineConfig(({ command }) => ({
  // Cordova may load the built app from file:// during development.
  // Relative asset URLs work with both file:// and https://localhost.
  base: command === 'build' ? './' : '/',
  plugins: [vue(), contentSecurityPolicyPlugin(), stripRemoteVantFontFallback()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'www',
    emptyOutDir: true,
    target: 'chrome100',
  },
  server: {
    host: '127.0.0.1',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      include: ['src/core/**', 'src/util/**'],
    },
  },
}));
