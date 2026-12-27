// Usage : node server/set-password.js
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { setPassword } from './auth.js';

let hidden = false;
const output = new Writable({ write(chunk, _, done) { if (!hidden) process.stdout.write(chunk); done(); } });
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret) {
  process.stdout.write(question);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  return value ?? '';
}

const dir = process.env.DATA_DIR ?? fileURLToPath(new URL('../data', import.meta.url));
try {
  const user = (await ask('Identifiant : ')).trim();
  const password = await ask('Mot de passe (12 caractères minimum, non affiché) : ', true);
  if (!user) throw new Error('Identifiant vide.');
  if (password !== (await ask('Confirmez le mot de passe : ', true))) throw new Error('Les deux saisies diffèrent.');
  await setPassword(dir, user, password);
  console.log('Accès enregistré.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
rl.close();
