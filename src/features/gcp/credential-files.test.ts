import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  credentialsDirectory,
  listEncryptedCredentials,
  readEncryptedCredentials,
  writeEncryptedCredential,
} from '@/features/gcp/credential-files';
import { decryptSecret, encryptSecret } from '@/features/gcp/secret-box';

const directories: string[] = [];

afterEach(async () => {
  delete process.env.CREDENTIALS_DIR;
  await Promise.all(
    directories.splice(0).map((dir) => rm(dir, { recursive: true })),
  );
});

async function useTempDir(): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), 'clouddeck-keys-'));
  directories.push(dir);
  process.env.CREDENTIALS_DIR = dir;
}

describe('credential files', () => {
  it('writes ciphertext to disk and keeps only the client email in metadata', async () => {
    await useTempDir();
    const ciphertext = encryptSecret(
      '{"client_email":"sa@example.com","private_key":"secret"}',
      'test-secret-test-secret-test-secret',
    );

    await writeEncryptedCredential({
      environmentId: 'env-1',
      capability: 'storage',
      clientEmail: 'sa@example.com',
      ciphertext,
    });

    const stored = await readFile(
      path.join(credentialsDirectory(), 'env-1', 'storage.enc'),
      'utf8',
    );
    const meta = await readFile(
      path.join(credentialsDirectory(), 'env-1', 'storage.meta.json'),
      'utf8',
    );
    expect(stored).toBe(ciphertext);
    expect(meta).not.toContain('private_key');
    expect(meta).toContain('sa@example.com');
    expect(
      decryptSecret(stored, 'test-secret-test-secret-test-secret'),
    ).toContain('private_key');

    await expect(listEncryptedCredentials('env-1')).resolves.toEqual([
      expect.objectContaining({
        capability: 'storage',
        clientEmail: 'sa@example.com',
      }),
    ]);
    await expect(readEncryptedCredentials()).resolves.toEqual([ciphertext]);
  });

  it('rejects path segments that could escape the credential directory', async () => {
    await useTempDir();
    await expect(
      writeEncryptedCredential({
        environmentId: '../etc',
        capability: 'storage',
        clientEmail: 'sa@example.com',
        ciphertext: 'cipher',
      }),
    ).rejects.toThrow(/environmentId/);
  });
});
