// Locking with a password: AES-256-GCM, with the key worked out from the password by PBKDF2-SHA-256.
// A locked file is "TLOCK1", 16 bytes of salt, 12 of nonce, then the sealed bytes. The start is sealed too, so any change shows.
import { Say } from './files';

const MARK = new TextEncoder().encode('TLOCK1'), ROUNDS = 600000, HEAD = MARK.length + 28;
async function key(password: string, salt: Uint8Array) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lock(data: Uint8Array, password: string) {
  const head = new Uint8Array(HEAD);
  head.set(MARK); crypto.getRandomValues(head.subarray(MARK.length));
  const salt = head.slice(MARK.length, MARK.length + 16), iv = head.slice(MARK.length + 16);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, await key(password, salt), data)), out = new Uint8Array(HEAD + sealed.length);
  out.set(head); out.set(sealed, HEAD);
  return out;
}
export const isLocked = (data: Uint8Array) => data.length >= HEAD + 16 && MARK.every((b, i) => data[i] === b);
export async function unlock(data: Uint8Array, password: string) {
  if (!isLocked(data)) throw new Say('This wasn’t locked here, or part of it is missing.');
  const head = data.slice(0, HEAD), k = await key(password, head.slice(MARK.length, MARK.length + 16));
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.slice(MARK.length + 16), additionalData: head }, k, data.subarray(HEAD))); }
  catch { throw new Say('That password doesn’t open it.'); }
}

/** A file with its name inside, so the locked copy gives nothing away. */
export async function lockFile(file: File, password: string) {
  const name = new TextEncoder().encode(file.name).slice(0, 60000), body = new Uint8Array(await file.arrayBuffer()), all = new Uint8Array(2 + name.length + body.length);
  all[0] = name.length >> 8; all[1] = name.length & 255; all.set(name, 2); all.set(body, 2 + name.length);
  return lock(all, password);
}
export async function unlockFile(file: File, password: string) {
  const all = await unlock(new Uint8Array(await file.arrayBuffer()), password), n = (all[0] << 8) | all[1];
  return { name: new TextDecoder().decode(all.subarray(2, 2 + n)).replace(/[/\\]/g, '-') || 'file', blob: new Blob([all.subarray(2 + n)]) };
}

export const toLink = (data: Uint8Array) => { let s = ''; for (let i = 0; i < data.length; i++) s += String.fromCharCode(data[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export function fromLink(text: string) {
  try { return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); } catch { throw new Say('Part of this link is missing. Ask for it again.'); }
}
