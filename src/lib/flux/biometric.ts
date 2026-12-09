/**
 * Unlock the hidden chats with the phone's fingerprint / face / screen-lock (WebAuthn "platform authenticator").
 * It is a local gate on this device: the credential is created once (after you open the vault with the password)
 * and its id is kept on this device only. The password always still works.
 */
/** scope فاضي = بصمة الخزنة (زي ما كانت). أي scope تاني (مثلاً f:<folderId>) = بصمة مجلد لوحده. */
const KEY = (uid: string, scope = '') => `flux-bio-v1:${uid}${scope ? ':' + scope : ''}`
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const rand = (n = 32) => crypto.getRandomValues(new Uint8Array(n))

export async function biometricSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) return false
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch { return false }
}
export const hasBiometric = (uid: string, scope = '') => { try { return !!localStorage.getItem(KEY(uid, scope)) } catch { return false } }
export const removeBiometric = (uid: string, scope = '') => { try { localStorage.removeItem(KEY(uid, scope)) } catch { /* ignore */ } }

export async function enrollBiometric(uid: string, scope = ''): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'FLUX', id: location.hostname },
        user: { id: new TextEncoder().encode(uid.slice(0, 60)), name: 'flux-vault', displayName: 'FLUX' },
        challenge: rand(),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null
    if (!cred) return false
    localStorage.setItem(KEY(uid, scope), b64(cred.rawId))
    return true
  } catch { return false }
}

export async function verifyBiometric(uid: string, scope = ''): Promise<boolean> {
  try {
    const id = localStorage.getItem(KEY(uid, scope))
    if (!id) return false
    const r = await navigator.credentials.get({
      publicKey: {
        challenge: rand(), rpId: location.hostname, userVerification: 'required', timeout: 60000,
        allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }],
      },
    })
    return !!r
  } catch { return false }
}
