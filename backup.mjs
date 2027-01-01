// Copia de seguridad automática en la nube: el estado se cifra en el propio teléfono
// antes de salir; el Worker de Cloudflare solo guarda bytes cifrados, nunca la clave.
// Cambiar esta URL por la que te dé `wrangler deploy` si no coincide.
const BACKUP_URL = 'https://metas-backup.cortese-federico-a2013.workers.dev';

const enc = new TextEncoder();
const dec = new TextDecoder();

function toHex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return arr;
}
function toB64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function fromB64(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

export function generateCredentials() {
  return { id: toHex(crypto.getRandomValues(new Uint8Array(12))), secret: toHex(crypto.getRandomValues(new Uint8Array(24))) };
}

async function deriveKey(secret, saltBytes) {
  const material = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 150000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encrypt(secret, obj) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(secret, salt);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}
async function decrypt(secret, blob) {
  const key = await deriveKey(secret, fromB64(blob.salt));
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.data));
  return JSON.parse(dec.decode(data));
}

let pushTimer;
export function scheduleBackup(state, onDone) {
  if (!state.settings.autoBackup || !state.settings.backupId || !state.settings.backupSecret) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushBackup(state).then(onDone).catch(() => {}), 2500);
}

export async function pushBackup(state) {
  const { backupId, backupSecret } = state.settings;
  if (!backupId || !backupSecret) throw new Error('Sin credenciales de copia de seguridad');
  const blob = await encrypt(backupSecret, state);
  const res = await fetch(BACKUP_URL + '/backup/' + backupId, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...blob, updatedAt: Date.now() }),
  });
  if (!res.ok) throw new Error('No se pudo guardar la copia de seguridad');
  return true;
}

export async function pullBackup(id, secret) {
  const res = await fetch(BACKUP_URL + '/backup/' + id);
  if (res.status === 404) throw new Error('No hay ninguna copia guardada con ese código');
  if (!res.ok) throw new Error('No se pudo consultar la copia de seguridad');
  const blob = await res.json();
  return decrypt(secret, blob);
}
