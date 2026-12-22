import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createServiceAccountJwt,
  parseServiceAccountJson,
} from './service-account-jwt';

describe('GCP service account credentials', () => {
  it('rejects invalid service account JSON', () => {
    expect(() => parseServiceAccountJson('{"type":"user"}')).toThrow(
      /service account key/,
    );
  });

  it('signs a JWT for the runtime service account', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwt = createServiceAccountJwt(
      {
        client_email: 'runtime@demo-project.iam.gserviceaccount.com',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      },
      1_700_000_000,
    );
    const [header, payload] = jwt.split('.');
    expect(header && payload).toBeTruthy();
    expect(
      JSON.parse(Buffer.from(header ?? '', 'base64url').toString()),
    ).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
    expect(
      JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()),
    ).toMatchObject({
      iss: 'runtime@demo-project.iam.gserviceaccount.com',
      aud: 'https://oauth2.googleapis.com/token',
    });
  });
});
