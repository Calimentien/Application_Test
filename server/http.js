// Échanges HTTP : en-têtes de protection, lecture des envois, compression des réponses.
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const compress = promisify(gzip);
const MAX_BODY = 20 * 1024 * 1024;
const WORTH_COMPRESSING = 1024;

export const HTML = { 'Content-Type': 'text/html; charset=utf-8' };
export const TEXT = { 'Content-Type': 'text/plain; charset=utf-8' };
export const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export async function readBody(req, limit = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Envoi trop volumineux'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export const readForm = async (req) => new URLSearchParams((await readBody(req, 4096)).toString());

/** Les moyens de répondre à une requête : send, json, et sendCompressed pour les fichiers et les données. */
export function responder(req, res) {
  const send = (status, content = '', headers = {}) => { res.writeHead(status, { ...HEADERS, ...headers }); res.end(content); };
  const accepted = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  // Jamais pour une page qui contient un jeton de formulaire : la taille d'une réponse compressée peut trahir un secret.
  const sendCompressed = async (status, content, headers) => {
    if (!accepted || content.length < WORTH_COMPRESSING) return send(status, content, headers);
    return send(status, await compress(content, { level: 4 }), { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
  };
  const json = (status, data) => sendCompressed(status, JSON.stringify(data), { 'Content-Type': 'application/json' });
  return { send, sendCompressed, json };
}
