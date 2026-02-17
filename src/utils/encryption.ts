/**
 * Simple encryption utilities for storing sensitive data like API keys.
 * Uses the Web Crypto API with AES-GCM encryption.
 *
 * Note: For a Chrome extension, the API key is inherently accessible to the user
 * since it's stored locally. This encryption primarily prevents casual exposure
 * (e.g., if someone briefly views the storage) rather than determined attackers.
 */

const ENCRYPTION_KEY_NAME = 'autoapply_encryption_key';

async function getOrCreateKey(): Promise<CryptoKey> {
  // Try to retrieve existing key from Chrome storage
  const stored = await new Promise<string | null>((resolve) => {
    chrome.storage.local.get(ENCRYPTION_KEY_NAME, (result: { [key: string]: unknown }) => {
      resolve((result[ENCRYPTION_KEY_NAME] as string) || null);
    });
  });

  if (stored) {
    const keyData = JSON.parse(stored);
    return crypto.subtle.importKey(
      'jwk',
      keyData,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  }

  // Generate a new key
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  // Store the key
  const exportedKey = await crypto.subtle.exportKey('jwk', key);
  await new Promise<void>((resolve) => {
    chrome.storage.local.set(
      { [ENCRYPTION_KEY_NAME]: JSON.stringify(exportedKey) },
      resolve
    );
  });

  return key;
}

export async function encrypt(plaintext: string): Promise<string> {
  const key = await getOrCreateKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );

  // Combine IV + encrypted data and encode as base64
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);

  return btoa(String.fromCharCode(...combined));
}

export async function decrypt(ciphertext: string): Promise<string> {
  const key = await getOrCreateKey();

  // Decode from base64
  const combined = new Uint8Array(
    atob(ciphertext)
      .split('')
      .map((c) => c.charCodeAt(0))
  );

  // Split IV and encrypted data
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );

  const decoder = new TextDecoder();
  return decoder.decode(decrypted);
}
