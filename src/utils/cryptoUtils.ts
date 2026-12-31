/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Enterprise cryptographic utility using standard Web Crypto API.
 * Never stores passwords in plaintext.
 */

export function generateSalt(length = 16): string {
  const array = new Uint8Array(length);
  window.crypto.getRandomValues(array);
  return Array.from(array)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateUID(prefix = 'user'): string {
  const random = generateSalt(8);
  return `${prefix}_${Date.now()}_${random}`;
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}__DES__${password}`);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPassword(
  providedPassword: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const hash = await hashPassword(providedPassword, salt);
  return hash === expectedHash;
}
