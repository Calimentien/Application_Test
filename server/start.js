import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
createApp({
  dataDir: process.env.DATA_DIR ?? fileURLToPath(new URL('../data', import.meta.url)),
  distDir: fileURLToPath(new URL('../dist', import.meta.url)),
  secureCookie: process.env.COOKIE_SECURE !== 'false',
  trustProxy: process.env.TRUST_PROXY === 'true',
}).listen(port, () => console.log(`Application à l’écoute sur le port ${port}`));
