// PIN-код + Face ID (WebAuthn, локальне розблокування)
import { meta, setMeta } from './db.js';

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));

async function hash(pin, salt) {
  const data = new TextEncoder().encode(salt + ':' + pin);
  return b64(await crypto.subtle.digest('SHA-256', data));
}

export const hasPin = async () => !!(await meta('pinHash'));
export async function setPin(pin) { const salt = b64(rnd(16)); await setMeta('pinSalt', salt); await setMeta('pinHash', await hash(pin, salt)); }
export async function checkPin(pin) { return (await hash(pin, await meta('pinSalt'))) === (await meta('pinHash')); }
export async function removePin() { await setMeta('pinHash', null); await setMeta('faceId', null); }

export async function faceIdSupported() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
export const faceIdEnabled = async () => !!(await meta('faceId'));

export async function enableFaceId() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: rnd(32), rp: { name: 'Мій день', id: location.hostname },
    user: { id: rnd(16), name: 'me', displayName: 'Мій день' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    timeout: 60000, attestation: 'none' } });
  await setMeta('faceId', b64(cred.rawId));
}
export async function disableFaceId() { await setMeta('faceId', null); }

export async function faceIdUnlock() {
  const id = await meta('faceId');
  if (!id) return false;
  try {
    const r = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    return !!r;
  } catch { return false; }
}
