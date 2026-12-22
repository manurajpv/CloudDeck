import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secret-box';

describe('service account secret box', () => {
  it('round-trips a JSON key and rejects the wrong secret', () => {
    const secret = 'credentials-encryption-key-at-least-32';
    const plaintext =
      '{"client_email":"sa@example.com","private_key":"secret"}';
    const encrypted = encryptSecret(plaintext, secret);
    expect(encrypted).not.toContain('private_key');
    expect(decryptSecret(encrypted, secret)).toBe(plaintext);
    expect(() => decryptSecret(encrypted, `${secret}-other`)).toThrow();
  });
});
