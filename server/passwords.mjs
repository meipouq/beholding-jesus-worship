import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);

export async function newCredentials(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });
  return { salt, hash: 'scrypt-v1:' + key.toString('hex') };
}

export async function matches(password, { salt, hash }) {
  if (typeof password !== 'string' || !password || typeof hash !== 'string') return false;
  let value;
  if (hash.startsWith('scrypt-v1:')) {
    const key = await derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });
    value = 'scrypt-v1:' + key.toString('hex');
  } else {
    // Compatibility with existing HTTPS sign-ins. Upgrade after a successful login.
    value = createHash('sha256')
      .update((salt || 'default_salt') + password + 'bjc_salt_key_2026')
      .digest('hex');
  }
  return Buffer.byteLength(hash) === value.length && timingSafeEqual(Buffer.from(value), Buffer.from(hash));
}
