import { defineConfig } from 'vite';

// En production, le navigateur interdit à la page tout envoi de données (connect-src 'none').
const csp = "default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [{
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: mode === 'server' ? csp.replace("connect-src 'none'", "connect-src 'self'") : csp }, injectTo: 'head-prepend' }],
  }],
}));
